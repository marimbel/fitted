/**
 * middleware/verifyGoogleToken.js
 *
 * Verifies a Google ID token -- what the frontend gets from "Sign in
 * with Google" (Google Identity Services). One Google consent screen
 * covers both sign-in and the Photos Picker scope, which is why Google
 * sign-in is Fitted's main way in.
 *
 * This file only knows how to check a GOOGLE token. The middleware
 * routes actually use is middleware/verifyAuthToken.js, which accepts
 * either a Google token (checked here) or a Firebase email/password
 * token, and attaches the same req.user either way.
 *
 * The frontend sends the ID token as a normal bearer token:
 *   Authorization: Bearer <idToken>
 *
 * Note this is a DIFFERENT token from the Google OAuth *access* token
 * used for the Photos Picker API (see services/googlePhotosService.js).
 * The ID token says "who is this person" (verified here); the access
 * token says "this app may call the Photos Picker API on their behalf"
 * and is sent separately in the request body for the photos routes.
 */
import { OAuth2Client } from "google-auth-library";

const client = new OAuth2Client(process.env.GOOGLE_OAUTH_CLIENT_ID);

/**
 * Verifies one Google ID token and returns the user it belongs to, or
 * throws if the token is invalid/expired.
 */
export async function verifyGoogleIdToken(idToken) {
  const ticket = await client.verifyIdToken({
    idToken,
    audience: process.env.GOOGLE_OAUTH_CLIENT_ID,
  });
  const payload = ticket.getPayload();

  // `sub` is Google's stable, unique id for this account — this is what
  // every Firestore path uses as {uid}, never the email (emails can
  // change; sub never does).
  return {
    uid: payload.sub,
    email: payload.email,
    name: payload.name,
    picture: payload.picture,
    provider: "google",
  };
}
