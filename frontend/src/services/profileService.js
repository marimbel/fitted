/**
 * services/profileService.js
 *
 * Reads/writes the signed-in user's own profile document in Firestore
 * (users/{uid}) through the backend -- see backend/routes/auth.js.
 * Works the same whichever way the user signed in (Google or
 * email/password): the backend figures out who they are from the ID
 * token, this file never needs to know.
 */
import { apiFetch } from "./apiClient.js";

/**
 * Merges `preferences` (e.g. the LookBuilder quiz's
 * { gender, style, season, category }) into users/{uid}.preferences.
 */
export async function savePreferences({ idToken, preferences }) {
  return apiFetch("/api/auth/preferences", {
    idToken,
    method: "PUT",
    body: JSON.stringify({ preferences }),
  });
}
