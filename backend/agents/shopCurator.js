/**
 * agents/shopCurator.js
 *
 * ShopCurator -- personalizes the Shop page. It reads what this shopper
 * has told Fitted, directly or by what they did, and picks the Shop
 * products (the live Mock Shop catalog) that suit them, each with a
 * one-line reason.
 *
 *   1. ProfileBuilder (code)   -- turns three signals into one shopper
 *      profile: the pieces in My Closet (hearted items from anywhere),
 *      the LookBuilder answers saved on users/{uid}.preferences, and the
 *      last few style requests (voice or typed) in users/{uid}/styleRequests.
 *   2. CandidateFilter (code)  -- the Shop catalog minus anything already
 *      in the closet (no point recommending what they saved).
 *   3. Curator (Gemini)        -- ranks the candidates for this profile,
 *      score 1-10 plus a reason that names the signal it used.
 *   4. PickRules (code)        -- keeps real catalog ids only, drops weak
 *      scores and duplicates, at most MAX_PICKS.
 *
 * Same split as every other agent here: the model judges taste, code
 * decides the facts. With no signals at all it doesn't call Gemini.
 * `deps` lets tests swap in fakes for Gemini, Firestore and the catalog.
 */
import { generateStructured } from "../services/geminiService.js";
import { fetchMockShopProducts } from "../services/mockShopService.js";
import { db } from "../config/firestore.js";
import { shopPicksSchema } from "./schemas.js";

export const MAX_PICKS = 8;
export const MIN_SCORE = 5;
const MAX_CLOSET_ITEMS = 40;
const RECENT_REQUESTS = 5;

/** Step 1 (pure code, unit-tested): one profile from the three signals. */
export function buildShopperProfile({ closetItems = [], preferences = {}, requests = [] }) {
  const items = closetItems.slice(0, MAX_CLOSET_ITEMS).filter((item) => item && item.name);
  const categories = {};
  items.forEach((item) => {
    const category = item.category || "Other";
    categories[category] = (categories[category] || 0) + 1;
  });
  const prices = items.map((item) => Number(item.price)).filter((p) => p > 0).sort((a, b) => a - b);
  const priceRange = prices.length
    ? { min: prices[0], max: prices[prices.length - 1], median: prices[Math.floor(prices.length / 2)] }
    : null;
  const recentRequests = requests.slice(0, RECENT_REQUESTS).map((r) => ({
    said: r.rawTranscript || "",
    occasion: r.occasion || "",
    budget: r.budget || 0,
    mustHaves: r.mustHaves || [],
    avoid: r.avoid || [],
  }));
  const hasSignals = items.length > 0 || Object.keys(preferences || {}).length > 0 || recentRequests.length > 0;
  return {
    closet: items.map((item) => ({ name: String(item.name).slice(0, 100), category: item.category || "", price: Number(item.price) || null })),
    categories,
    priceRange,
    lookBuilder: preferences || {},
    recentRequests,
    hasSignals,
  };
}

/** Step 2 (pure code): the Shop catalog minus what's already in the closet. */
export function candidatesFor(products, closetIds = []) {
  const saved = new Set(closetIds);
  return products.filter((product) => !saved.has(product.id));
}

/** Step 4 (pure code, unit-tested): real ids only, confident picks, best first. */
export function applyPickRules(picks = [], candidates = []) {
  const byId = new Map(candidates.map((product) => [product.id, product]));
  const seen = new Set();
  return picks
    .filter((pick) => byId.has(pick.id) && Number(pick.score) >= MIN_SCORE && !seen.has(pick.id) && seen.add(pick.id))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PICKS)
    .map((pick) => ({ product: byId.get(pick.id), score: pick.score, reason: String(pick.reason || "").slice(0, 200) }));
}

export async function loadSignals(firestore, uid) {
  let preferences = {};
  let requests = [];
  try {
    const profile = await firestore.doc(`users/${uid}`).get();
    preferences = (profile.exists && profile.data().preferences) || {};
  } catch {
    // no profile yet -- fine
  }
  try {
    const snap = await firestore.collection(`users/${uid}/styleRequests`).orderBy("parsedAt", "desc").limit(RECENT_REQUESTS).get();
    requests = snap.docs.map((doc) => doc.data());
  } catch {
    // no requests yet -- fine
  }
  return { preferences, requests };
}

export async function runShopCurator({ uid, closetItems = [] }, deps = {}) {
  const generate = deps.generate || generateStructured;
  const firestore = deps.firestore || db;
  const fetchProducts = deps.fetchProducts || (() => fetchMockShopProducts());
  const trace = [];

  const [{ preferences, requests }, products] = await Promise.all([loadSignals(firestore, uid), fetchProducts()]);
  const profile = buildShopperProfile({ closetItems, preferences, requests });
  trace.push({
    agent: "ProfileBuilder",
    detail: `${profile.closet.length} closet piece(s), ${Object.keys(profile.lookBuilder).length ? "LookBuilder answers" : "no LookBuilder answers"}, ${profile.recentRequests.length} past request(s)`,
  });

  const candidates = candidatesFor(products, closetItems.map((item) => item.id));
  trace.push({ agent: "CandidateFilter", detail: `${candidates.length} of ${products.length} Shop products not already in the closet` });

  const signals = { closetCount: profile.closet.length, hasLookBuilder: Object.keys(profile.lookBuilder).length > 0, requestCount: profile.recentRequests.length };
  if (!profile.hasSignals || candidates.length === 0) {
    trace.push({ agent: "Curator", detail: "Skipped: nothing to personalize from yet" });
    return { picks: [], summary: "", signals, trace };
  }

  const catalog = candidates.map(({ id, name, category, price }) => ({ id, name, category, price }));
  const prompt =
    "You are ShopCurator, Fitted's personal shopper. Pick the products from this Shop catalog that best suit " +
    "this shopper, based on what is in their closet, their LookBuilder answers and what they asked for recently. " +
    "Use ONLY ids from the catalog. Give each pick a score from 1 to 10 and a reason of at most 20 words that " +
    "names the signal you used (e.g. 'Goes with the pink sneakers in your closet'). Pick up to " + MAX_PICKS + ".\n\n" +
    "Shopper profile:\n" + JSON.stringify(profile, null, 2) +
    "\n\nShop catalog:\n" + JSON.stringify(catalog, null, 2) +
    "\n\nAlso return a one-sentence summary of what you picked and why.";
  const ranked = await generate([{ text: prompt }], shopPicksSchema, { label: "ShopCurator", uid });
  const picks = applyPickRules(ranked?.picks, candidates);
  trace.push({ agent: "Curator", detail: `Gemini ranked ${ranked?.picks?.length || 0} product(s)` });
  trace.push({ agent: "PickRules", detail: `Kept ${picks.length} (real ids, score >= ${MIN_SCORE}, max ${MAX_PICKS})` });

  return { picks, summary: ranked?.summary || "", signals, trace };
}
