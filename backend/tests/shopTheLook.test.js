import { test } from "node:test";
import assert from "node:assert/strict";
import { planPieceQueries, filterByBudget, runShopTheLook } from "../agents/shopTheLook.js";

test("planPieceQueries builds one query per piece with gender, colour and fabric", () => {
  const plans = planPieceQueries(
    { productIds: ["p11", "p08", "nope"] },
    { mustHaves: ["for women", "colors: white, beige", "fabric: linen"] }
  );
  assert.equal(plans.length, 2);
  assert.equal(plans[0].query, "women's white linen Camp Collar Linen Shirt");
  assert.equal(plans[1].piece.id, "p08");
});

test("filterByBudget keeps products under the cap, or the cheapest when none fit", () => {
  const results = [{ id: "a", priceValue: 30 }, { id: "b", priceValue: 90 }, { id: "c", priceValue: null }];
  assert.deepEqual(filterByBudget(results, 50).kept.map((r) => r.id), ["a"]);
  const none = filterByBudget([{ id: "x", priceValue: 120 }, { id: "y", priceValue: 80 }], 40);
  assert.equal(none.overBudget, true);
  assert.deepEqual(none.kept.map((r) => r.id), ["y", "x"]);
  assert.equal(filterByBudget(results, 0).kept.length, 3);
});

test("runShopTheLook retrieves real products, ranks them, and drops weak or invented matches", async () => {
  const searchShopping = async (query) => ({
    results: [
      { id: "1", title: `${query} A`, price: "$40.00", priceValue: 40, store: "Store A", link: "https://a", image: "https://a.jpg" },
      { id: "2", title: `${query} B`, price: "$300.00", priceValue: 300, store: "Store B", link: "https://b", image: "https://b.jpg" },
    ],
  });
  const generate = async () => ({
    matches: [
      { forItem: 0, candidateId: "p0-1", score: 9, reason: "Same shirt" },
      { forItem: 1, candidateId: "p1-1", score: 4, reason: "weak" },
      { forItem: 0, candidateId: "made-up", score: 10, reason: "invented" },
    ],
    summary: "ok",
  });
  const out = await runShopTheLook(
    { look: { name: "Weekend", productIds: ["p11", "p08"] }, styleRequest: { budget: 200 } },
    { searchShopping, generate }
  );
  assert.equal(out.pieces.length, 2);
  assert.equal(out.pieces[0].matches.length, 1);
  assert.equal(out.pieces[0].matches[0].store, "Store A");
  assert.equal(out.pieces[1].matches.length, 0, "score below 6 is dropped");
  assert.equal(out.cheapestTotal, null, "no total when a piece has no match");
  assert.deepEqual(out.trace.map((t) => t.agent), ["QueryPlanner", "ShoppingSearch", "Ranker"]);
  // $300 product was filtered out by the budget share before ranking.
  assert.ok(out.trace[1].detail[0].includes("under $"));
});
