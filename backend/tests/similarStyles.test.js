/**
 * tests/similarStyles.test.js
 *
 * Find Similar Styles agent (agents/similarStyles.js) with every external
 * call faked through `deps` -- no Gemini, no SerpApi, no network.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { runFindSimilar, planSearches, applyMatchRules, MAX_SEARCHES } from "../agents/similarStyles.js";
import { normalizeShoppingResults } from "../services/shoppingSearchService.js";

const profile = (index, itemType, gender, searchQuery) => ({
  index, itemType, gender, searchQuery, colors: ["camel"], materials: ["wool"], silhouette: "relaxed", styleWords: ["minimal"],
});

describe("planSearches", () => {
  test("adds the gender word, merges duplicates, respects the budget", () => {
    const plans = planSearches([
      profile(0, "coat", "women", "camel wool coat"),
      profile(1, "coat", "women", "wool camel coat"), // same words -> merged
      profile(2, "loafers", "men", "men's leather loafers"),
      profile(3, "bag", "women", "tan tote bag"),
      profile(4, "scarf", "unisex", "cashmere scarf"),
      profile(5, "belt", "men", "brown belt"),
    ]);
    assert.equal(plans.length, MAX_SEARCHES);
    assert.deepEqual(plans[0], { query: "women's camel wool coat", forItems: [0, 1] });
    assert.equal(plans[1].query, "men's leather loafers"); // gender word not doubled
    assert.equal(plans[3].query, "cashmere scarf"); // unisex: no gender word
  });
});

describe("applyMatchRules", () => {
  const byId = new Map([["a", { id: "a" }], ["b", { id: "b" }], ["c", { id: "c" }]]);
  test("drops low scores, unknown ids and duplicates; best first", () => {
    const out = applyMatchRules(
      [
        { forItem: 0, candidateId: "a", score: 7, reason: "ok" },
        { forItem: 0, candidateId: "b", score: 9, reason: "great" },
        { forItem: 1, candidateId: "b", score: 8, reason: "dup" }, // b already used
        { forItem: 1, candidateId: "c", score: 4, reason: "weak" }, // below min
        { forItem: 1, candidateId: "zzz", score: 10, reason: "made up" }, // not a real candidate
      ],
      byId
    );
    assert.deepEqual(out.get(0).map((p) => p.id), ["b", "a"]);
    assert.equal(out.get(1), undefined);
  });
});

describe("normalizeShoppingResults", () => {
  test("maps SerpApi rows and drops rows without link or image", () => {
    const rows = normalizeShoppingResults({
      shopping_results: [
        { product_id: "1", title: "Coat", price: "$120.00", extracted_price: 120, source: "Store", product_link: "https://x/1", thumbnail: "https://img/1" },
        { product_id: "2", title: "No image", product_link: "https://x/2" },
      ],
    });
    assert.deepEqual(rows, [{ id: "1", title: "Coat", price: "$120.00", priceValue: 120, store: "Store", link: "https://x/1", image: "https://img/1" }]);
  });
});

describe("runFindSimilar (whole agent, faked tools)", () => {
  test("reads, plans, searches, ranks and returns grouped matches with a trace", async () => {
    const calls = { searches: [] };
    const deps = {
      fetchImage: async () => ({ data: "AAAA", mimeType: "image/jpeg" }),
      searchShopping: async (query) => {
        calls.searches.push(query);
        return { results: [
          { id: "p1", title: `${query} A`, price: "$90", store: "S", link: "https://s/1", image: "https://i/1" },
          { id: "p2", title: `${query} B`, price: "$80", store: "S", link: "https://s/2", image: "https://i/2" },
        ] };
      },
      generate: async (parts, schema, meta) => {
        if (meta.label === "FindSimilar.StyleReader") {
          assert.ok(parts.some((p) => p.inlineData), "photos are sent to Gemini");
          return { items: [profile(0, "trench coat", "women", "beige trench coat"), profile(1, "loafers", "men", "black loafers")] };
        }
        return {
          matches: [
            { forItem: 0, candidateId: "s0-p1", score: 9, reason: "Same belted beige trench." },
            { forItem: 0, candidateId: "s1-p1", score: 9, reason: "Wrong item's search -- must be rejected." },
            { forItem: 1, candidateId: "s1-p2", score: 8, reason: "Sleek black penny loafer." },
            { forItem: 1, candidateId: "s1-p1", score: 3, reason: "Too chunky." },
          ],
          summary: "Polished neutrals.",
        };
      },
    };
    const out = await runFindSimilar(
      { likedItems: [
        { id: "i1", name: "Quiet Luxury Coats", category: "Coats", image: "https://fitted/1.jpg" },
        { id: "i2", name: "Tailored Shoes", category: "Shoes", image: "https://fitted/2.jpg" },
      ], uid: "u1" },
      deps
    );
    assert.deepEqual(calls.searches, ["women's beige trench coat", "men's black loafers"]);
    assert.deepEqual(out.groups[0].matches.map((m) => m.title), ["women's beige trench coat A"]);
    assert.deepEqual(out.groups[1].matches.map((m) => m.title), ["men's black loafers B"]);
    assert.equal(out.summary, "Polished neutrals.");
    assert.deepEqual(out.trace.map((t) => t.agent), ["StyleReader", "SearchPlanner", "ShoppingSearch", "Ranker"]);
    assert.ok(out.trace.every((t) => t.status === "ok"));
  });

  test("one failed search is reported but the others still return results", async () => {
    let n = 0;
    const out = await runFindSimilar(
      { likedItems: [{ name: "a", image: "https://x/a" }, { name: "b", image: "https://x/b" }], uid: "u" },
      {
        fetchImage: async () => null,
        searchShopping: async () => {
          if (n++ === 0) throw new Error("quota");
          return { results: [{ id: "z", title: "Z", price: "$1", store: "S", link: "https://l", image: "https://i" }] };
        },
        generate: async (parts, schema, meta) =>
          meta.label === "FindSimilar.StyleReader"
            ? { items: [profile(0, "top", "women", "silk top"), profile(1, "skirt", "women", "midi skirt")] }
            : { matches: [{ forItem: 1, candidateId: "s1-z", score: 8, reason: "r" }], summary: "s" },
      }
    );
    assert.match(out.trace[2].detail[0], /failed \(quota\)/);
    assert.equal(out.groups[1].matches.length, 1);
  });
});
