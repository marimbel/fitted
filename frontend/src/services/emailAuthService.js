/**
 * services/emailAuthService.js
 *
 * Email + password sign-up and sign-in, backed by Firebase
 * Authentication. Two steps each time, in this order:
 *
 *   1. Firebase (client SDK): create the account / check the password.
 *      The password goes from this browser to Firebase's servers over
 *      HTTPS and is salted + hashed there -- it is never sent to
 *      Fitted's own backend, never logged, never stored by this app.
 *      Firebase answers with an ID token proving who signed in.
 *   2. Fitted's backend (routes/auth.js): called with that ID token.
 *      It verifies the token with the Firebase Admin SDK and saves /
 *      reads the user's PROFILE (email, name, username, preferences)
 *      in Firestore at users/{uid}.
 *
 * Both functions resolve to { idToken, profile, message } -- the same
 * idToken + profile pair Google sign-in produces, so the rest of the
 * app (useGoogleAuth.js's session, every apiFetch call) treats an
 * email account exactly like a Google one.
 */
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { firebaseAuth } from "../config/firebaseClient.js";
import { apiFetch } from "./apiClient.js";

/**
 * Creates a new account. If step 2 fails after step 1 succeeded (say
 * the backend was unreachable), the account still exists in Firebase;
 * signing in later works, and POST /api/auth/login creates the missing
 * profile document then.
 */
export async function createEmailAccount({ name, username, email, password }) {
  const credential = await createUserWithEmailAndPassword(firebaseAuth, email, password);
  const idToken = await credential.user.getIdToken();

  const result = await apiFetch("/api/auth/register", {
    idToken,
    method: "POST",
    body: JSON.stringify({ name, username }),
  });
  return { idToken, profile: result.user, message: result.message };
}

/** Signs in to an existing account. */
export async function signInWithEmail({ email, password }) {
  const credential = await signInWithEmailAndPassword(firebaseAuth, email, password);
  const idToken = await credential.user.getIdToken();

  const result = await apiFetch("/api/auth/login", { idToken, method: "POST" });
  return { idToken, profile: result.user, message: "Signed in" };
}

// Firebase reports problems as codes like "auth/weak-password". These
// are the ones a real person can run into, in plain words.
const FRIENDLY_ERRORS = {
  "auth/email-already-in-use": "An account with that email already exists — try signing in instead.",
  "auth/invalid-email": "That doesn't look like a valid email address.",
  "auth/weak-password": "Please choose a password with at least 6 characters.",
  "auth/invalid-credential": "That email and password don't match an account.",
  "auth/user-not-found": "That email and password don't match an account.",
  "auth/wrong-password": "That email and password don't match an account.",
  "auth/too-many-requests": "Too many attempts — please wait a few minutes and try again.",
  "auth/network-request-failed": "Couldn't reach the sign-in service. Check your connection and try again.",
  "auth/operation-not-allowed": "Email sign-in isn't switched on for this Firebase project yet.",
};

/** Turns a thrown error from either function above into a sentence to show the user. */
export function describeAuthError(err) {
  return FRIENDLY_ERRORS[err?.code] || err?.message || "Something went wrong. Please try again.";
}
