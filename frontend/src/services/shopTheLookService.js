import { apiFetch } from "./apiClient.js";

/**
 * shopTheLookService.js
 *
 * Calls the Shop the Look agent (backend agents/shopTheLook.js): for one
 * recommended look, real products like each piece from Google Shopping,
 * with prices and store links.
 * Returns { lookName, pieces: [{ piece, matches, budgetCap, overBudget }], cheapestTotal, trace }.
 */
export async function requestShopTheLook({ idToken, look, styleRequest }) {
  return apiFetch("/api/looks/shop", {
    idToken,
    method: "POST",
    body: JSON.stringify({ look: { name: look.name, productIds: look.productIds }, styleRequest }),
  });
}
