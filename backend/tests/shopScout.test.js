import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanQuery, pickRandom, mergeResults, searchStores, discoverForShopper, RUN_QUERIES, MAX_RESULTS, STARTER_QUERIES } from "../agents/shopScout.js";
import { consumeIpQuota } from "../services/usageLimits.js";

const item = (id, title) => ({ id, title, link: `https://store/${id}`, image: "img", price: "$10", priceValue: 10, store: "Store" });

function fakeFirestore({ preferences, requests = [] } = {}) {
  return {
    doc: () => ({ get: async () => ({ exists: Boolean(preferences), data: () => ({ preferences }) }) }),
    collection: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: requests.map((r) => ({ data: () => r })) }) }) }) }),
  };
}

test("cleanQuery trims, collapses spaces and caps length", () => {
  assert.equal(cleanQuery("  disco   dress \n"), "disco dress");
  assert.equal(cleanQuery("x".repeat(200)).length, 80);
  assert.equal(cleanQuery(null), "");
});

test("pickRandom returns distinct items and depends on the random source", () => {
  const list = ["a", "b", "c", "d"];
  const first = pickRandom(list, 2, () => 0);
  const second = pickRandom(list, 2, () => 0.99);
  assert.equal(new Set(first).size, 2);
  assert.notDeepEqual(first, second);
  assert.deepEqual(list, ["a", "b", "c", "d"]); // input untouched
});

test("mergeResults interleaves searches, drops repeats and tags the reason", () => {
  const merged = mergeResults([
    { query: "q1", reason: "r1", results: [item("1", "Red Dress"), item("2", "Blue Dress")] },
    { query: "q2", reason: "r2", results: [item("3", "Green Coat"), item("1", "Red Dress")] },
  ]);
  assert.deepEqual(merged.map((p) => p.id), ["1", "3", "2"]);
  assert.equal(merged[1].reason, "r2");
  assert.equal(merged[1].query, "q2");
});

test("searchStores runs one cleaned Google Shopping search", async () => {
  const calls = [];
  const out = await searchStores({ query: " disco  dress " }, { search: async (q) => (calls.push(q), { results: [item("1", "Sequin Disco Dress")], cached: false }) });
  assert.deepEqual(calls, ["disco dress"]);
  assert.equal(out.results[0].title, "Sequin Disco Dress");
  await assert.rejects(() => searchStores({ query: "  " }, { search: async () => ({ results: [] }) }));
});

test("discoverForShopper with no signals skips Gemini and shuffles starter searches", async () => {
  let geminiCalled = false;
  const searched = [];
  const out = await discoverForShopper(
    { uid: "u1", closetItems: [] },
    {
      firestore: fakeFirestore(),
      generate: async () => { geminiCalled = true; },
      search: async (q) => (searched.push(q), { results: [item(q, q)] }),
    }
  );
  assert.equal(geminiCalled, false);
  assert.equal(out.personalized, false);
  assert.equal(searched.length, RUN_QUERIES);
  searched.forEach((q) => assert.ok(STARTER_QUERIES.some((s) => s.query === q)));
});

test("discoverForShopper uses the QueryPlanner's searches and survives one failed search", async () => {
  const out = await discoverForShopper(
    { uid: "u1", closetItems: [{ id: "p1", name: "Floral Wrap Dress", category: "Dresses", price: 118 }] },
    {
      firestore: fakeFirestore(),
      random: () => 0,
      generate: async () => ({
        queries: [
          { query: "pink floral midi dress", reason: "Because you saved the floral wrap dress" },
          { query: "PINK FLORAL MIDI DRESS", reason: "duplicate" },
          { query: "tan leather sandals", reason: "Goes with your dresses" },
        ],
      }),
      search: async (q) => {
        if (q === "tan leather sandals") throw new Error("SerpApi down");
        return { results: Array.from({ length: 20 }, (_, i) => item(`${q}-${i}`, `${q} ${i}`)) };
      },
    }
  );
  assert.equal(out.personalized, true);
  assert.equal(out.searches.length, 2); // the duplicate was dropped before the shuffle
  assert.equal(out.results.length, MAX_RESULTS);
  assert.ok(out.results.every((p) => p.reason === "Because you saved the floral wrap dress"));
  assert.ok(out.trace.some((t) => t.detail.includes("failed")));
});

test("consumeIpQuota limits guests per IP per day", () => {
  const now = new Date("2026-12-01T10:00:00Z");
  assert.equal(consumeIpQuota("1.2.3.4", "t", 2, { now }).allowed, true);
  assert.equal(consumeIpQuota("1.2.3.4", "t", 2, { now }).allowed, true);
  assert.equal(consumeIpQuota("1.2.3.4", "t", 2, { now }).allowed, false);
  assert.equal(consumeIpQuota("5.6.7.8", "t", 2, { now }).allowed, true);
  assert.equal(consumeIpQuota("1.2.3.4", "t", 2, { now: new Date("2026-12-02T10:00:00Z") }).allowed, true);
});
