/**
 * services/shoppingSearchService.js
 *
 * The "web shopping" tool the Find Similar Styles agent calls: one search
 * on Google Shopping (via SerpApi, https://serpapi.com/google-shopping-api)
 * returns real products with a price, store and buy link.
 *
 * Every SerpApi call in the backend goes through here (same single-point
 * idea as geminiService.js), so the key, caching and result shape live in
 * one place:
 *   - SERPAPI_KEY comes from the environment (Cloud Run secret / .env).
 *   - Results are cached in memory for 6 hours per query: the free plan is
 *     250 searches a month, and the same liked item is often searched again.
 *   - Results are normalized to { id, title, price, priceValue, store,
 *     link, image } so the agent never sees SerpApi's raw format.
 */
const SERPAPI_URL = process.env.SERPAPI_URL || "https://serpapi.com/search.json";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map(); // query -> { at, results }

export function normalizeShoppingResults(data, limit = 16) {
  const rows = data?.shopping_results || [];
  return rows
    .map((row, index) => ({
      id: String(row.product_id || row.position || index),
      title: row.title || "",
      price: row.price || "",
      priceValue: typeof row.extracted_price === "number" ? row.extracted_price : null,
      store: row.source || "",
      link: row.product_link || row.link || "",
      image: row.thumbnail || row.serpapi_thumbnail || "",
    }))
    .filter((p) => p.title && p.link && p.image)
    .slice(0, limit);
}

/**
 * Google Shopping search. Returns normalized products (possibly empty).
 * Throws when SerpApi is not configured or reports an error, so the agent
 * can record the failure in its trace instead of silently returning nothing.
 */
import { trackApiCall } from "./apiCallTracking.js";

export async function searchGoogleShopping(query, { limit = 16 } = {}) {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) {
    throw new Error("SERPAPI_KEY is not set on the server (needed for Find Similar Styles).");
  }
  const key = query.trim().toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return { results: hit.results.slice(0, limit), cached: true };
  }

  const params = new URLSearchParams({ engine: "google_shopping", q: query, api_key: apiKey, gl: "us", hl: "en" });
  // Logged to Cloud Logging + GA4 (never the api key -- only the query).
  const data = await trackApiCall({ api: "serpapi", event: "google_shopping", detail: { query } }, async () => {
    const response = await fetch(`${SERPAPI_URL}?${params}`, { signal: AbortSignal.timeout(25000) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.error) {
      throw new Error(body.error || `Shopping search failed (HTTP ${response.status})`);
    }
    return body;
  });
  const results = normalizeShoppingResults(data, 40);
  cache.set(key, { at: Date.now(), results });
  return { results: results.slice(0, limit), cached: false };
}

/** Test helper: start every test with an empty cache. */
export function clearShoppingCache() {
  cache.clear();
}
