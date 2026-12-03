import { apiFetch } from "./apiClient.js";
import { withAgent } from "./agentActivity.js";

/**
 * findSimilarService.js
 *
 * Calls the Find Similar Styles agent (backend agents/similarStyles.js).
 * likedItems: [{ id, name, category, image }] -- image must be a full
 * URL the server can download (Inspiration items already store one).
 * Returns { groups, summary, searchesUsed, trace }.
 */
export async function requestFindSimilar({ idToken, likedItems }) {
  return withAgent("Find Similar Styles", () => apiFetch("/api/similar-styles", {
    idToken,
    method: "POST",
    body: JSON.stringify({
      likedItems: likedItems.map(({ id, name, category, image }) => ({
        id,
        name,
        category,
        image: image ? new URL(image, window.location.origin).href : "",
      })),
    }),
  }));
}
