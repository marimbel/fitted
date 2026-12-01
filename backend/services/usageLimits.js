/**
 * services/usageLimits.js
 *
 * Per-user daily limits for features that spend a shared paid/limited
 * quota -- e.g. Find Similar Styles uses Google Shopping searches from
 * SerpApi's 250/month free plan, so one person shouldn't be able to use
 * them all up.
 *
 * Counts live in Firestore: users/{uid}/usage/{YYYY-MM-DD} = { findSimilar: 2 }
 * (UTC days). A transaction makes "check, then increment" atomic, so two
 * requests at the same moment can't both slip past the limit.
 */
import { db } from "../config/firestore.js";

export function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * Counts one use of `feature` for `uid` if they're under `limit` today.
 * Returns { allowed, used, limit }. If Firestore is unreachable the request
 * is allowed (fail open) -- a broken counter shouldn't break the feature.
 */
export async function consumeDailyQuota(uid, feature, limit, { firestore = db, now = new Date() } = {}) {
  const ref = firestore.collection(`users/${uid}/usage`).doc(todayKey(now));
  try {
    return await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const used = (snap.exists ? snap.data()[feature] : 0) || 0;
      if (used >= limit) return { allowed: false, used, limit };
      tx.set(ref, { [feature]: used + 1 }, { merge: true });
      return { allowed: true, used: used + 1, limit };
    });
  } catch {
    return { allowed: true, used: null, limit };
  }
}

// Guests (not signed in) have no uid, so a few public features are
// limited per IP address instead. Kept in memory: approximate (each Cloud
// Run instance counts on its own, and a restart resets it), which is
// fine for a soft limit protecting the SerpApi quota.
const ipCounts = new Map(); // "day|feature|ip" -> count

export function consumeIpQuota(ip, feature, limit, { now = new Date() } = {}) {
  const day = todayKey(now);
  const key = `${day}|${feature}|${ip || "unknown"}`;
  for (const k of ipCounts.keys()) if (!k.startsWith(day)) ipCounts.delete(k); // forget past days
  const used = ipCounts.get(key) || 0;
  if (used >= limit) return { allowed: false, used, limit };
  ipCounts.set(key, used + 1);
  return { allowed: true, used: used + 1, limit };
}
