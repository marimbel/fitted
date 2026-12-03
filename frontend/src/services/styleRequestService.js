/**
 * services/styleRequestService.js
 *
 * The typed-text counterpart to useVoiceRecorder.js's voice path --
 * isolates the one real API call (POST /api/audio/parse-text) behind a
 * single function, same pattern as tryOnService.js's requestTryOn.
 *
 * Both this and the voice recorder end up producing the exact same
 * structured styleRequest shape (see backend/agents/schemas.js's
 * styleRequestSchema), so AddStylesModal.jsx and FittingRoomPage.jsx
 * can treat "typed" and "spoken" as two inputs to one result, not two
 * separate features.
 */
import { apiFetch } from "./apiClient.js";
import { withAgent } from "./agentActivity.js";

export async function requestTextStyleRequest({ idToken, text }) {
  const { styleRequest } = await withAgent("TextRequestParsing", () =>
    apiFetch("/api/audio/parse-text", {
      idToken,
      method: "POST",
      body: JSON.stringify({ text }),
    })
  );
  return styleRequest;
}

/**
 * "Recommend looks based on my past searches": loads the last few parsed
 * requests (GET /api/audio/recent) and merges them into one request --
 * the newest request's occasion, budget, formality and weather, plus the
 * must-haves and avoid words from all of them -- for the agent pipeline.
 * Returns null when there are no past searches yet.
 */
export async function buildRequestFromPastSearches({ idToken }) {
  const { requests } = await apiFetch("/api/audio/recent", { idToken });
  if (!requests.length) return null;
  const [latest] = requests;
  const unique = (lists) => [...new Set(lists.flat().map((word) => word.trim()).filter(Boolean))].slice(0, 8);
  return {
    ...latest,
    mustHaves: unique(requests.map((request) => request.mustHaves || [])),
    avoid: unique(requests.map((request) => request.avoid || [])),
    rawTranscript: `Based on your last ${requests.length} search${requests.length > 1 ? "es" : ""}: ${requests
      .map((request) => request.rawTranscript || request.occasion)
      .filter(Boolean)
      .map((text) => `“${text}”`)
      .join(", ")}`,
    fromPastSearches: requests.length,
  };
}
