/**
 * routes/auth.js
 *
 * Account endpoints. Who the caller is always comes from the verified
 * ID token (middleware/verifyAuthToken.js -> req.user), never from the
 * request body.
 *
 *   GET  /api/auth/me           -> the verified user (used right after
 *                                  "Sign in with Google")
 *   POST /api/auth/register     -> email/password accounts: save the new
 *                                  user's profile, answer "User account
 *                                  created"
 *   POST /api/auth/login        -> email/password accounts: record the
 *                                  sign-in, return the saved profile
 *   PUT  /api/auth/preferences  -> either kind of account: save style
 *                                  preferences on the user's profile
 *
 * How email/password sign-up actually works, start to finish:
 *   1. The browser gives the email + password to the Firebase client
 *      SDK, which sends them over HTTPS to Firebase Authentication.
 *      Firebase salts + hashes the password and creates the account.
 *      (The password never reaches this server -- see
 *      config/firebaseAdmin.js.)
 *   2. Firebase hands the browser an ID token proving who signed in.
 *   3. The browser calls POST /register here with that token. The
 *      Admin SDK verifies it, and this file writes the user's PROFILE
 *      -- email, name, username, preferences -- to Firestore at
 *      users/{uid}.
 * So: Firebase Authentication owns the credentials, Firestore owns the
 * profile, and the uid ties the two together.
 */
import { Router } from "express";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { authLimiter } from "../middleware/rateLimiters.js";
import { db } from "../config/firestore.js";

const router = Router();

// The only preference fields the profile stores -- anything else in
// the request body is ignored rather than written to the database.
const PREFERENCE_FIELDS = ["gender", "style", "season", "category"];

// Trims a value typed by the user to a sane length; anything that
// isn't a string becomes "".
function cleanText(value, maxLength = 60) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

router.get("/me", verifyAuthToken, (req, res) => {
  res.json({ user: req.user });
});

router.post("/register", authLimiter, verifyAuthToken, async (req, res) => {
  try {
    if (req.user.provider !== "password") {
      return res.status(400).json({ error: "Register is only for email/password accounts." });
    }

    const name = cleanText(req.body.name);
    const username = cleanText(req.body.username, 30);
    if (!name || !username) {
      return res.status(400).json({ error: "name and username are required" });
    }

    const now = new Date().toISOString();
    const profile = {
      email: req.user.email,
      name,
      username,
      authProvider: "password",
      preferences: {},
      createdAt: now,
      lastLoginAt: now,
    };
    await db.doc(`users/${req.user.uid}`).set(profile);

    res.status(201).json({
      success: true,
      message: "User account created",
      user: { uid: req.user.uid, email: profile.email, name, username, provider: "password" },
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.post("/login", authLimiter, verifyAuthToken, async (req, res) => {
  try {
    const profileRef = db.doc(`users/${req.user.uid}`);
    // merge: true -> only lastLoginAt/email change; everything else on
    // the profile (name, username, preferences) is left as it was.
    await profileRef.set({ email: req.user.email, lastLoginAt: new Date().toISOString() }, { merge: true });
    const profile = (await profileRef.get()).data() || {};

    res.json({
      success: true,
      user: {
        uid: req.user.uid,
        email: req.user.email,
        name: profile.name || req.user.name || req.user.email,
        username: profile.username || null,
        provider: req.user.provider,
        preferences: profile.preferences || {},
      },
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.put("/preferences", verifyAuthToken, async (req, res) => {
  try {
    const submitted = req.body.preferences;
    if (!submitted || typeof submitted !== "object") {
      return res.status(400).json({ error: "preferences (an object) is required" });
    }

    const preferences = {};
    for (const field of PREFERENCE_FIELDS) {
      const value = cleanText(submitted[field]);
      if (value) preferences[field] = value;
    }

    // merge: true also creates the profile document if this user has
    // never had one (e.g. a Google account, which doesn't go through
    // /register).
    await db.doc(`users/${req.user.uid}`).set(
      { email: req.user.email, preferences, preferencesUpdatedAt: new Date().toISOString() },
      { merge: true }
    );
    res.json({ success: true, preferences });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

export default router;
