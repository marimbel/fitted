/**
 * shopPicksService.js
 *
 * "Picked for you" on the Shop page: asks the ShopCurator agent
 * (backend/agents/shopCurator.js) to rank the Shop catalog for this
 * shopper. The backend adds their LookBuilder answers and past style
 * requests from Firestore; we send what's in My Closet.
 *
 * Results are cached for the browser session per closet (sessionStorage),
 * so visiting the Shop again doesn't spend another Gemini call unless the
 * closet changed or the user presses "Refresh picks".
 */
import { apiFetch } from "./apiClient.js";
import { withAgent } from "./agentActivity.js";

const CACHE_PREFIX = "fitted.shopPicks.";

function cacheKey(closetItems) {
  return CACHE_PREFIX + closetItems.map((item) => item.id).sort().join("|");
}

export function readCachedPicks(closetItems) {
  try {
    return JSON.parse(window.sessionStorage.getItem(cacheKey(closetItems)));
  } catch {
    return null;
  }
}

export async function requestShopPicks({ idToken, closetItems }) {
  const result = await withAgent("ShopCurator", () => apiFetch("/api/shop/picks", {
    idToken,
    method: "POST",
    body: JSON.stringify({
      closetItems: closetItems.map(({ id, name, category, price }) => ({ id, name, category, price })),
    }),
  }));
  try {
    window.sessionStorage.setItem(cacheKey(closetItems), JSON.stringify(result));
  } catch {
    // storage blocked -- just don't cache
  }
  return result;
}
