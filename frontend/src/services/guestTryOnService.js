/**
 * guestTryOnService.js
 *
 * "Try it without signing in": virtual try-on on one of Fitted's sample
 * model photos (backend/assets/models). The server picks the model photo
 * by id -- guests never upload a photo -- and limits each visitor to a
 * few free tries a day. See POST /api/try-on/guest in routes/tryOn.js.
 */
import { apiFetch } from "./apiClient.js";
import { withAgent } from "./agentActivity.js";

export async function fetchSampleModels() {
  return apiFetch("/api/try-on/sample-models");
}

export async function requestGuestTryOn({ modelId, product }) {
  try {
    return await withAgent("Virtual Try-On", () =>
      apiFetch("/api/try-on/guest", {
        method: "POST",
        body: JSON.stringify({ modelId, productImageUrl: product.image }),
      }),
      { doing: `drawing ${product.name} on the sample model` }
    );
  } catch (err) {
    return { success: false, error: err.message };
  }
}
