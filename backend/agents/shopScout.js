/**
 * agents/shopScout.js
 *
 * ShopScout -- brings REAL products from Google Shopping (SerpApi) into
 * the Shop page and the Fitting Room's "Add more Styles" search.
 *
 * Two entry points:
 *
 *   searchStores()  -- "Search for items": the shopper types (or says)
 *     what they want, e.g. "disco dress". One Google Shopping search,
 *     cleaned and de-duplicated by code. No Gemini call, so it is fast.
 *
 *   discoverForShopper() -- "Suggested for you":
 *     1. ProfileBuilder (code)   -- the same shopper profile ShopCurator
 *        uses: My Closet, LookBuilder answers, past style requests.
 *     2. QueryPlanner (Gemini)   -- writes up to MAX_QUERIES Google
 *        Shopping searches that suit this shopper, each with a short
 *        reason ("Because you saved the floral wrap dress").
 *     3. Shuffle (code)          -- picks RUN_QUERIES of them at random,
 *        so every refresh suggests something different.
 *     4. Shopper (SerpApi)       -- runs those searches.
 *     5. Merge (code)            -- interleaves the results, drops
 *        duplicates, keeps at most MAX_RESULTS, tags each with its reason.
 *   With no signals yet it skips Gemini and shuffles STARTER_QUERIES.
 *
 * Same split as every other agent here: the model suggests, code decides
 * what actually reaches the page. `deps` lets tests swap in fakes.
 */
import { generateStructured } from "../services/geminiService.js";
import { searchGoogleShopping } from "../services/shoppingSearchService.js";
import { db } from "../config/firestore.js";
import { buildShopperProfile, loadSignals } from "./shopCurator.js";
import { shopQueriesSchema } from "./schemas.js";

export const MAX_QUERIES = 6;
export const RUN_QUERIES = 2;
export const MAX_RESULTS = 12;
export const STARTER_QUERIES = [
  { query: "linen button down shirt women", reason: "A warm-weather staple" },
  { query: "wool camel coat", reason: "A classic that goes with everything" },
  { query: "satin slip midi skirt", reason: "Easy to dress up or down" },
  { query: "white leather sneakers minimalist", reason: "Goes with almost any outfit" },
  { query: "floral wrap midi dress", reason: "Popular with Fitted testers" },
  { query: "wide leg trousers neutral", reason: "A relaxed everyday shape" },
  { query: "cashmere crew neck sweater", reason: "A soft layering basic" },
  { query: "black ankle boots block heel", reason: "Works from day to night" },
];

/** Trims a typed or spoken request into a safe search query. */
export function cleanQuery(text) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

/** Picks `count` different items at random (Fisher-Yates on a copy). */
export function pickRandom(list, count, random = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

/**
 * Takes one result list per search and interleaves them (1st of each,
 * then 2nd of each, ...) so no single search fills the page. Drops
 * repeats (same link or same title) and tags each product with the
 * search and reason it came from.
 */
export function mergeResults(groups, limit = MAX_RESULTS) {
  const seen = new Set();
  const merged = [];
  const longest = Math.max(0, ...groups.map((g) => g.results.length));
  for (let i = 0; i < longest && merged.length < limit; i += 1) {
    for (const group of groups) {
      const product = group.results[i];
      if (!product) continue;
      const key = product.link || product.title.toLowerCase();
      const titleKey = product.title.toLowerCase();
      if (seen.has(key) || seen.has(titleKey)) continue;
      seen.add(key);
      seen.add(titleKey);
      merged.push({ ...product, query: group.query, reason: group.reason || "" });
      if (merged.length >= limit) break;
    }
  }
  return merged;
}

/** "Search for items": one real Google Shopping search. */
export async function searchStores({ query }, deps = {}) {
  const search = deps.search || searchGoogleShopping;
  const cleaned = cleanQuery(query);
  if (!cleaned) throw new Error("Type what you're looking for first.");
  const { results, cached } = await search(cleaned, { limit: MAX_RESULTS });
  const products = mergeResults([{ query: cleaned, reason: "", results }]);
  return {
    query: cleaned,
    results: products,
    trace: [{ agent: "Shopper", detail: `Google Shopping "${cleaned}": ${products.length} product(s)${cached ? " (cached)" : ""}` }],
  };
}

/** "Suggested for you": Gemini plans searches from the profile, code shuffles and runs two. */
export async function discoverForShopper({ uid, closetItems = [] }, deps = {}) {
  const generate = deps.generate || generateStructured;
  const search = deps.search || searchGoogleShopping;
  const firestore = deps.firestore || db;
  const random = deps.random || Math.random;
  const trace = [];

  const { preferences, requests } = await loadSignals(firestore, uid);
  const profile = buildShopperProfile({ closetItems, preferences, requests });
  trace.push({
    agent: "ProfileBuilder",
    detail: `${profile.closet.length} closet piece(s), ${Object.keys(profile.lookBuilder).length ? "LookBuilder answers" : "no LookBuilder answers"}, ${profile.recentRequests.length} past request(s)`,
  });

  let planned = STARTER_QUERIES;
  let personalized = false;
  if (profile.hasSignals) {
    const prompt =
      "You are ShopScout, Fitted's personal shopper. Write up to " + MAX_QUERIES + " Google Shopping searches for real " +
      "clothing this shopper would like, based on their closet, LookBuilder answers and recent requests. " +
      "Each query is 3-7 plain words a shopper would type (garment, color or material, style). Cover different " +
      "kinds of pieces, include one pleasant surprise, and respect any budget or 'avoid' they mentioned. " +
      "Don't repeat items they already own. For each, give a reason of at most 12 words that names the signal " +
      "(e.g. 'Because you saved the floral wrap dress').\n\nShopper profile:\n" + JSON.stringify(profile, null, 2);
    const answer = await generate([{ text: prompt }], shopQueriesSchema, { label: "ShopScout.QueryPlanner", uid });
    const cleaned = (answer?.queries || [])
      .map((q) => ({ query: cleanQuery(q.query), reason: String(q.reason || "").slice(0, 120) }))
      .filter((q, i, all) => q.query && all.findIndex((o) => o.query.toLowerCase() === q.query.toLowerCase()) === i)
      .slice(0, MAX_QUERIES);
    if (cleaned.length > 0) {
      planned = cleaned;
      personalized = true;
    }
    trace.push({ agent: "QueryPlanner", detail: `Gemini wrote ${cleaned.length} search(es)` });
  } else {
    trace.push({ agent: "QueryPlanner", detail: "Skipped: nothing to personalize from yet, using starter searches" });
  }

  const chosen = pickRandom(planned, RUN_QUERIES, random);
  trace.push({ agent: "Shuffle", detail: `Picked ${chosen.map((q) => `"${q.query}"`).join(" and ")} at random` });

  const settled = await Promise.allSettled(chosen.map((q) => search(q.query, { limit: MAX_RESULTS })));
  const groups = settled.map((outcome, i) => ({
    ...chosen[i],
    results: outcome.status === "fulfilled" ? outcome.value.results : [],
    error: outcome.status === "rejected" ? outcome.reason?.message : null,
  }));
  groups.forEach((g) => trace.push({ agent: "Shopper", detail: g.error ? `"${g.query}" failed: ${g.error}` : `"${g.query}": ${g.results.length} product(s)` }));
  if (groups.every((g) => g.error)) throw new Error(groups[0].error);

  const results = mergeResults(groups);
  trace.push({ agent: "Merge", detail: `Kept ${results.length} (no repeats, max ${MAX_RESULTS})` });
  return { personalized, searches: chosen, results, trace };
}
