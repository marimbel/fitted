/**
 * webShopService.js
 *
 * Real products from Google Shopping, through the ShopScout agent
 * (backend/agents/shopScout.js):
 *
 *   searchStores()    -> POST /api/shop/search   ("Search for items" and
 *                        the Fitting Room's "Add more Styles"; works
 *                        signed out too, with a smaller daily limit)
 *   discoverItems()   -> POST /api/shop/discover ("Suggested for you";
 *                        signed in -- reads the shopper's profile)
 *
 * toProduct() turns a store result into the same product shape the rest
 * of the app uses ({ id, name, category, price, image }), so a real
 * product can be hearted into My Closet or put on the Stage like any
 * catalog piece.
 */
import { apiFetch } from "./apiClient.js";
import { withAgent } from "./agentActivity.js";

const DISCOVER_CACHE_KEY = "fitted.shopDiscover";

export async function searchStores({ idToken, query }) {
  return withAgent("ShopScout", () => apiFetch("/api/shop/search", { idToken, method: "POST", body: JSON.stringify({ query }) }), {
    doing: `searching real stores for “${query}”`,
  });
}

export function readCachedDiscover() {
  try {
    return JSON.parse(window.sessionStorage.getItem(DISCOVER_CACHE_KEY));
  } catch {
    return null;
  }
}

export async function discoverItems({ idToken, closetItems }) {
  const result = await withAgent("ShopScout", () => apiFetch("/api/shop/discover", {
    idToken,
    method: "POST",
    body: JSON.stringify({ closetItems: closetItems.map(({ id, name, category, price }) => ({ id, name, category, price })) }),
  }), { doing: "planning searches from your closet and past requests" });
  try {
    window.sessionStorage.setItem(DISCOVER_CACHE_KEY, JSON.stringify(result));
  } catch {
    // storage blocked -- just don't cache
  }
  return result;
}

// A rough category from the product title, so filters and try-on know
// what kind of piece it is.
const CATEGORY_WORDS = [
  ["Dresses", ["dress", "gown", "jumpsuit", "romper"]],
  ["Outerwear", ["coat", "jacket", "blazer", "parka", "trench", "poncho", "cardigan"]],
  ["Shoes", ["shoe", "sneaker", "boot", "heel", "sandal", "loafer", "pump", "flat"]],
  ["Bottoms", ["pant", "trouser", "jean", "skirt", "short", "legging", "jogger"]],
  ["Tops", ["shirt", "top", "tee", "blouse", "sweater", "hoodie", "tank", "turtleneck", "knit"]],
];

export function guessCategory(title = "") {
  const lower = title.toLowerCase();
  const hit = CATEGORY_WORDS.find(([, words]) => words.some((word) => lower.includes(word)));
  return hit ? hit[0] : "Tops";
}

export function toProduct(result, source) {
  return {
    id: `web-${result.id}`,
    name: result.title,
    category: guessCategory(result.title),
    price: result.priceValue ?? 0,
    image: result.image,
    link: result.link,
    store: result.store,
    source,
  };
}
