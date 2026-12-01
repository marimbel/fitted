import { test } from "node:test";
import assert from "node:assert/strict";
import { buildShopperProfile, candidatesFor, applyPickRules, runShopCurator, MAX_PICKS } from "../agents/shopCurator.js";

const PRODUCTS = [
  { id: "s1", name: "Pink Hoodie", category: "Tops", price: 40, image: "a" },
  { id: "s2", name: "Black Joggers", category: "Bottoms", price: 55, image: "b" },
  { id: "s3", name: "Wool Coat", category: "Outerwear", price: 220, image: "c" },
];

// A tiny fake Firestore: one profile doc and a styleRequests collection.
function fakeFirestore({ preferences, requests = [] } = {}) {
  return {
    doc: () => ({ get: async () => ({ exists: Boolean(preferences), data: () => ({ preferences }) }) }),
    collection: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: requests.map((r) => ({ data: () => r })) }) }) }) }),
  };
}

test("buildShopperProfile combines closet, LookBuilder answers and past requests", () => {
  const profile = buildShopperProfile({
    closetItems: [{ name: "Canvas Sneaker", category: "Shoes", price: 16 }, { name: "Turtleneck", category: "Tops", price: 10 }],
    preferences: { style: "Workout Clothes" },
    requests: [{ rawTranscript: "fall workout clothes under 50", budget: 50, avoid: ["bold prints"] }],
  });
  assert.deepEqual(profile.categories, { Shoes: 1, Tops: 1 });
  assert.deepEqual(profile.priceRange, { min: 10, max: 16, median: 16 });
  assert.equal(profile.recentRequests[0].budget, 50);
  assert.equal(profile.hasSignals, true);
  assert.equal(buildShopperProfile({}).hasSignals, false);
});

test("candidatesFor drops pieces already in the closet; applyPickRules keeps real, confident picks", () => {
  const candidates = candidatesFor(PRODUCTS, ["s3"]);
  assert.deepEqual(candidates.map((p) => p.id), ["s1", "s2"]);
  const picks = applyPickRules(
    [
      { id: "s2", score: 7, reason: "ok" },
      { id: "s1", score: 9, reason: "best" },
      { id: "s1", score: 8, reason: "duplicate" },
      { id: "s3", score: 10, reason: "already saved" },
      { id: "nope", score: 10, reason: "invented" },
      { id: "s2", score: 2, reason: "weak" },
    ],
    candidates
  );
  assert.deepEqual(picks.map((p) => p.product.id), ["s1", "s2"]);
  assert.equal(picks[0].reason, "best");
  assert.ok(MAX_PICKS >= 2);
});

test("runShopCurator calls Gemini with the profile, and skips it when there are no signals", async () => {
  let prompt = null;
  const generate = async (parts) => {
    prompt = parts[0].text;
    return { picks: [{ id: "s1", score: 9, reason: "Matches your pink sneakers" }], summary: "Soft pastels" };
  };
  const out = await runShopCurator(
    { uid: "u1", closetItems: [{ id: "x", name: "Pink Sneaker", category: "Shoes", price: 16 }] },
    { generate, firestore: fakeFirestore({ preferences: { style: "Workout Clothes" } }), fetchProducts: async () => PRODUCTS }
  );
  assert.ok(prompt.includes("Workout Clothes") && prompt.includes("Pink Sneaker"));
  assert.equal(out.picks[0].product.name, "Pink Hoodie");
  assert.equal(out.signals.hasLookBuilder, true);

  let called = false;
  const empty = await runShopCurator(
    { uid: "u2", closetItems: [] },
    { generate: async () => { called = true; return { picks: [], summary: "" }; }, firestore: fakeFirestore(), fetchProducts: async () => PRODUCTS }
  );
  assert.equal(called, false);
  assert.deepEqual(empty.picks, []);
});
