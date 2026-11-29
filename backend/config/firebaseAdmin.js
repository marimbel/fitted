/**
 * config/firebaseAdmin.js
 *
 * One shared Firebase ADMIN SDK instance for the backend -- the
 * server-side, trusted half of Firebase Authentication. The frontend
 * uses the regular Firebase client SDK to create accounts and sign in
 * with an email + password (frontend/src/services/emailAuthService.js);
 * this side only ever does one thing with it: verify the ID token that
 * sign-in produced (middleware/verifyAuthToken.js).
 *
 * Worth being clear about what is NOT here: passwords. A password is
 * typed in the browser and sent by the Firebase client SDK, over HTTPS,
 * straight to Google's Identity Platform servers, which salt + hash it
 * (scrypt) before storing it. It never passes through this Express app
 * and is never written to Firestore -- so there is nothing for our own
 * code to encrypt, and nothing of ours to leak.
 *
 * Credentials work the same way as config/firestore.js: Application
 * Default Credentials (the Cloud Run service account in production,
 * `gcloud auth application-default login` locally). FIREBASE_PROJECT_ID
 * only needs setting if the Firebase project is a different project
 * from GCP_PROJECT_ID -- adding Firebase to the existing Google Cloud
 * project (the simplest setup) makes them the same id.
 */
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const firebaseApp = initializeApp({
  credential: applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID || process.env.GCP_PROJECT_ID,
});

export const firebaseAuth = getAuth(firebaseApp);
