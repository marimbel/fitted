/**
 * services/apiCallTracking.js
 *
 * One helper so EVERY external API call is recorded the same way, as
 * the Analytics & Logging requirement asks:
 *   - a Cloud Logging entry (loggingService.js): what happened, how long
 *     it took, and the error if it failed
 *   - a GA4 server-side event (analyticsService.js): "external_api_call"
 *     with the api name, label, duration and status, so GA4 can chart
 *     how often each API is used
 *
 * geminiService.js and googlePhotosService.js log their calls directly;
 * this wraps the others (SerpApi Google Shopping, Vertex AI embeddings,
 * Vertex AI virtual try-on).
 *
 * Usage:
 *   const data = await trackApiCall({ api: "serpapi", event: "google_shopping" }, () => fetch(...));
 */
import { trackServerEvent } from "./analyticsService.js";
import { logApiCall } from "./loggingService.js";

export async function trackApiCall({ api, event, uid = "server", detail = {} }, makeCall) {
  const startedAt = Date.now();
  try {
    const result = await makeCall();
    const durationMs = Date.now() - startedAt;
    // Fire-and-forget: recording a call must never slow down or break it.
    trackServerEvent("external_api_call", { api, label: event, duration_ms: durationMs, status: "success" }, uid);
    logApiCall({ source: "backend", api, event, detail: { ...detail, durationMs, status: "success" } });
    return result;
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    trackServerEvent("external_api_call", { api, label: event, duration_ms: durationMs, status: "error" }, uid);
    logApiCall({ source: "backend", api, event, detail: { ...detail, durationMs, status: "error" }, error: err.message });
    throw err;
  }
}
