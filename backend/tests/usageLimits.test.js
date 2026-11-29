/**
 * tests/usageLimits.test.js -- daily quota with a tiny in-memory Firestore fake.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { consumeDailyQuota, todayKey } from "../services/usageLimits.js";

function fakeFirestore() {
  const docs = new Map();
  return {
    docs,
    collection: (path) => ({ doc: (id) => ({ key: `${path}/${id}` }) }),
    async runTransaction(fn) {
      return fn({
        get: async (ref) => ({ exists: docs.has(ref.key), data: () => docs.get(ref.key) }),
        set: (ref, data) => docs.set(ref.key, { ...(docs.get(ref.key) || {}), ...data }),
      });
    },
  };
}

test("allows up to the limit per user per day, then refuses", async () => {
  const firestore = fakeFirestore();
  const now = new Date("2026-11-29T12:00:00Z");
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await consumeDailyQuota("u1", "findSimilar", 3, { firestore, now }));
  assert.deepEqual(results.map((r) => r.allowed), [true, true, true, false]);
  assert.equal(firestore.docs.get(`users/u1/usage/${todayKey(now)}`).findSimilar, 3);
  // a new day starts fresh
  assert.equal((await consumeDailyQuota("u1", "findSimilar", 3, { firestore, now: new Date("2026-11-30T01:00:00Z") })).allowed, true);
});

test("fails open if Firestore is unavailable", async () => {
  const broken = { collection: () => ({ doc: () => ({}) }), runTransaction: async () => { throw new Error("down"); } };
  assert.equal((await consumeDailyQuota("u", "findSimilar", 3, { firestore: broken })).allowed, true);
});
