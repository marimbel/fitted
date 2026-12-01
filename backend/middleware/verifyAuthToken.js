/**
 * middleware/verifyAuthToken.js
 *
 * The auth check every protected route uses. Fitted has two real ways
 * to sign in, and each one gives the frontend a different kind of ID
 * token:
 *
 *   - "Sign in with Google" (Google Identity Services)
 *       -> a Google ID token, verified by verifyGoogleIdToken
 *          (middleware/verifyGoogleToken.js)
 *   - email + password (Firebase Authentication)
 *       -> a Firebase ID token, verified with the Firebase Admin SDK
 *          (config/firebaseAdmin.js)
 *
 * Both arrive the same way -- `Authorization: Bearer <idToken>` -- and
 * both end up as the same `req.user = { uid, email, name, picture,
 * provider }`, so no route needs to care which kind of account it is.
 * Everything a user owns lives under users/{uid} in Firestore either
 * way (a Google account's uid is Google's `sub`; an email account's is
 * its Firebase uid -- the two formats can't collide).
 *
 * How it tells the two apart: a JWT's middle segment is readable JSON,
 * and its `iss` (issuer) claim is different for each kind of token.
 * That peek is ONLY used to pick which verifier to run -- it trusts
 * nothing. The chosen verifier then checks the token's signature,
 * expiry and audience for real, so a forged `iss` just gets the token
 * rejected by the verifier it was routed to.
 */
import { verifyGoogleIdToken } from "./verifyGoogleToken.js";
import { firebaseAuth } from "../config/firebaseAdmin.js";

// Every Firebase ID token's issuer starts with this, followed by the
// Firebase project id.
const FIREBASE_ISSUER_PREFIX = "https://securetoken.google.com/";

/**
 * Reads (without verifying) the `iss` claim of a JWT. Returns "" for
 * anything that isn't a well-formed JWT -- which then simply fails
 * Google verification below.
 */
export function readTokenIssuer(idToken) {
  try {
    const payloadSegment = idToken.split(".")[1];
    const payload = JSON.parse(Buffer.from(payloadSegment, "base64url").toString("utf8"));
    return typeof payload.iss === "string" ? payload.iss : "";
  } catch {
    return "";
  }
}

/**
 * Verifies one Firebase ID token with the Admin SDK and returns the
 * user it belongs to, or throws if it's invalid/expired.
 */
async function verifyFirebaseIdToken(idToken) {
  const decoded = await firebaseAuth.verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email,
    // Only present if a display name was set on the Firebase account;
    // the name typed at sign-up is kept on the Firestore profile
    // instead (see routes/auth.js).
    name: decoded.name || null,
    picture: decoded.picture || null,
    provider: "password",
  };
}

export async function verifyAuthToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!idToken) {
    return res.status(401).json({ error: "Missing Authorization: Bearer <idToken> header" });
  }

  try {
    const isFirebaseToken = readTokenIssuer(idToken).startsWith(FIREBASE_ISSUER_PREFIX);
    req.user = isFirebaseToken ? await verifyFirebaseIdToken(idToken) : await verifyGoogleIdToken(idToken);
    next();
  } catch (err) {
    res.status(401).json({ error: "Invalid or expired ID token" });
  }
}

/**
 * For routes that work for guests too (e.g. POST /api/shop/search):
 * a valid token sets req.user exactly like verifyAuthToken; no token
 * leaves req.user unset; an invalid or expired token is a 401, so the
 * frontend still notices an expired sign-in.
 */
export function optionalAuthToken(req, res, next) {
  if (!(req.headers.authorization || "").startsWith("Bearer ")) return next();
  return verifyAuthToken(req, res, next);
}
