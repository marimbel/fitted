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

export async function requestTextStyleRequest({ idToken, text }) {
  const { styleRequest } = await apiFetch("/api/audio/parse-text", {
    idToken,
    method: "POST",
    body: JSON.stringify({ text }),
  });
  return styleRequest;
}
