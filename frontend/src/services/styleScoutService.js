/**
 * services/styleScoutService.js
 *
 * Isolates the real StyleScout agent call (POST /api/style-search)
 * behind one function, same pattern as every other *Service.js file in
 * this folder. Used by ExploreStyleModal.jsx's "Explore by Style" path:
 * the user picks a style archetype from Inspiration's own look-book
 * photos (data/styleArchetypes.js), and that photo becomes the
 * reference image StyleScout searches the catalog against.
 */
import { apiFetch } from "./apiClient.js";
import { withAgent } from "./agentActivity.js";

/**
 * Fetches a same-origin image (one of our own /images/... files) and
 * returns just its base64 payload, stripped of the data-URL prefix --
 * the same shape tryOnService.js's toBase64Body produces from an
 * uploaded photo, so StyleScout never needs to know whether its
 * reference image came from a file picker or a built-in style photo.
 */
async function imageUrlToBase64(url) {
  const response = await fetch(url);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function requestStyleScoutByArchetype({ idToken, archetypeImageUrl, styleDna, styleRequest }) {
  return withAgent("StyleScout", async () => {
    const imageBase64 = await imageUrlToBase64(archetypeImageUrl);
    return apiFetch("/api/style-search", {
      idToken,
      method: "POST",
      body: JSON.stringify({ imageBase64, styleDna, styleRequest }),
    });
  });
}
