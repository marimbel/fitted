/**
 * config/firebaseClient.js
 *
 * Sets up the Firebase CLIENT SDK for email + password sign-in (the
 * browser half of Firebase Authentication; the server half is
 * backend/config/firebaseAdmin.js).
 *
 * The three VITE_FIREBASE_* values come from the Firebase console
 * (Project settings > Your apps > Web app > SDK setup and
 * configuration). They identify the Firebase project, they are not
 * secrets -- every Firebase web app ships them in its page source, the
 * same way VITE_GOOGLE_OAUTH_CLIENT_ID is public. What protects
 * accounts is Firebase's own servers (and the password each user
 * chooses), not hiding these.
 *
 * If they aren't set (e.g. a fresh clone before Firebase is set up),
 * `firebaseAuth` is null and EmailAuthCard.jsx shows a short "not set
 * up yet" note instead of the form -- Google sign-in and the rest of
 * the site are unaffected.
 */
import { initializeApp } from "firebase/app";
import { initializeAuth, inMemoryPersistence } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

// inMemoryPersistence: Firebase itself keeps nothing in the browser
// after the page is left. Fitted already has ONE place a sign-in is
// remembered across pages (services/authSession.js, shared with Google
// sign-in) -- letting Firebase keep a second, separate copy would mean
// "Sign out" has two things to clear instead of one.
export const firebaseAuth = isFirebaseConfigured
  ? initializeAuth(initializeApp(firebaseConfig), { persistence: inMemoryPersistence })
  : null;
