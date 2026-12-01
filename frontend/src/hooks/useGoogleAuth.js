/**
 * hooks/useGoogleAuth.js
 *
 * Wraps Google Identity Services (the <script src="https://accounts.
 * google.com/gsi/client"> tag in app.html — see window.google there).
 * This one script provides two separate things we need:
 *
 *   1. google.accounts.id       - "Sign in with Google" -> an ID token
 *      that says WHO this person is. The backend verifies it in
 *      middleware/verifyGoogleToken.js.
 *   2. google.accounts.oauth2   - a separate consent flow for an
 *      OAuth *access* token with the Google Photos Picker scope, so
 *      the backend can call the Picker API on this person's behalf.
 *
 * Custom hooks (functions starting with `use`) are how React shares
 * stateful logic between components without repeating it — this one
 * encapsulates "how do we sign in with Google" so FittingRoomPage can
 * just call useGoogleAuth() and get back simple values/functions.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../services/apiClient.js";
import { trackEvent } from "../services/analytics.js";
import { logEvent, logError } from "../services/logger.js";
import { saveSession, loadSession, clearSession, tokenExpiresAt } from "../services/authSession.js";

const PHOTOS_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";

export function useGoogleAuth() {
  const [idToken, setIdToken] = useState(null);
  const [profile, setProfile] = useState(null); // { uid, email, name, picture }
  const [accessToken, setAccessToken] = useState(null);
  const tokenClientRef = useRef(null);
  // Shown by GoogleSignInButton after a sign-in ran out, e.g.
  // "Your Google sign-in expired. Please sign in again."
  const [sessionNotice, setSessionNotice] = useState(null);

  const clientId = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID;

  // Restore a session saved on another page (e.g. the user signed in
  // on the Login page, then navigated to the Fitting Room) before
  // Google's own script has even finished loading. This only runs
  // once, on first mount -- see authSession.js for what's trusted here
  // versus what the backend independently re-verifies on every call.
  useEffect(() => {
    const saved = loadSession();
    if (saved) {
      setIdToken(saved.idToken);
      setProfile(saved.profile);
      if (saved.accessToken) setAccessToken(saved.accessToken);
    }
  }, []);

  // Single source of truth for persisting the session: runs whenever
  // idToken/profile/accessToken actually change, instead of calling
  // saveSession() from inside two separate callbacks (which would each
  // need to read the OTHER two values out of stale closures).
  useEffect(() => {
    if (idToken && profile) {
      saveSession({ idToken, profile, accessToken });
    }
  }, [idToken, profile, accessToken]);

  // ---- Expiry ----
  // Google ID tokens last one hour. When this one runs out (a timer set
  // for its `exp`), or the backend rejects it with 401 (apiClient.js
  // fires "fitted:auth-expired"), sign out so the UI shows the sign-in
  // button again with a short explanation, then ask Google to sign the
  // user back in quietly (One Tap; it only appears if Google can do it).
  const expireSession = useCallback(() => {
    setIdToken(null);
    setProfile(null);
    setAccessToken(null);
    clearSession();
    setSessionNotice("Your Google sign-in expired (they last an hour). Please sign in again.");
    logEvent("sign_in_expired", {});
    try {
      window.google?.accounts?.id?.prompt();
    } catch {
      // One Tap unavailable -- the sign-in button is right there
    }
  }, []);

  useEffect(() => {
    if (!idToken) return undefined;
    const msLeft = tokenExpiresAt(idToken) - Date.now();
    if (msLeft <= 0) {
      expireSession();
      return undefined;
    }
    if (!Number.isFinite(msLeft)) return undefined;
    const timerId = setTimeout(expireSession, Math.min(msLeft, 2 ** 31 - 1));
    return () => clearTimeout(timerId);
  }, [idToken, expireSession]);

  useEffect(() => {
    window.addEventListener("fitted:auth-expired", expireSession);
    return () => window.removeEventListener("fitted:auth-expired", expireSession);
  }, [expireSession]);

  // ---- Wait for Google's script ----
  // app.html / login.html load https://accounts.google.com/gsi/client
  // with `async defer`, so React often mounts BEFORE window.google
  // exists. We poll briefly until it appears (or give up after ~10s
  // and report "failed", e.g. an ad blocker stopped the script).
  // googleStatus: "loading" -> "ready" | "failed" | "no-client-id"
  const [googleStatus, setGoogleStatus] = useState(clientId ? "loading" : "no-client-id");

  useEffect(() => {
    if (!clientId) return undefined;
    let attempts = 0;
    let timerId = null;

    function initializeGoogle() {
      window.google.accounts.id.initialize({
        client_id: clientId,
        // Lets One Tap sign a returning user straight back in after expiry.
        auto_select: true,
        callback: async (response) => {
          setSessionNotice(null);
          setIdToken(response.credential);
          // Ask the backend to verify the token and send back the
          // trusted profile, rather than trusting whatever we decode
          // client-side ourselves.
          try {
            const { user } = await apiFetch("/api/auth/me", { idToken: response.credential });
            setProfile(user);
            trackEvent({ category: "Auth", action: "Signed In", label: "Google Sign-In" });
            logEvent("sign_in_succeeded", { uid: user?.uid });
          } catch (err) {
            setProfile(null);
            setIdToken(null);
            logError("sign_in_failed", err);
          }
        },
      });

      // The access-token client is separate from sign-in: it's only
      // requested (and only prompts the user) when something that
      // actually needs Photos access is clicked.
      tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: PHOTOS_SCOPE,
        callback: (tokenResponse) => setAccessToken(tokenResponse.access_token),
      });
      setGoogleStatus("ready");
    }

    function checkForGoogle() {
      if (window.google?.accounts?.id) {
        initializeGoogle();
      } else if (attempts++ < 100) {
        timerId = setTimeout(checkForGoogle, 100);
      } else {
        setGoogleStatus("failed");
        logError("google_script_missing", new Error("accounts.google.com/gsi/client did not load"));
      }
    }

    checkForGoogle();
    return () => clearTimeout(timerId);
  }, [clientId]);

  // Draws Google's official button into a given element. Each
  // GoogleSignInButton calls this with its OWN element, when its modal
  // opens -- so it works no matter which page the button is on, how
  // many buttons exist, or whether the page mounted before Google's
  // script loaded (the three reasons the old single shared ref showed
  // an empty modal).
  const renderGoogleButton = useCallback(
    (element) => {
      if (googleStatus !== "ready" || !element) return;
      element.innerHTML = "";
      window.google.accounts.id.renderButton(element, {
        theme: "outline",
        size: "large",
        text: "signin_with",
        width: 280,
      });
    },
    [googleStatus]
  );

  function requestPhotosAccess() {
    tokenClientRef.current?.requestAccessToken();
  }

  // Lets a sign-in that happened somewhere else become THE session --
  // used by the Login page's email + password card (EmailAuthCard.jsx /
  // services/emailAuthService.js). Setting these two pieces of state is
  // all it takes: the effect above saves them, and from then on the app
  // can't tell (and doesn't need to) whether the ID token came from
  // Google or from Firebase -- the backend accepts either
  // (middleware/verifyAuthToken.js).
  function adoptSession({ idToken: newIdToken, profile: newProfile }) {
    setSessionNotice(null);
    setIdToken(newIdToken);
    setProfile(newProfile);
  }

  function signOut() {
    setIdToken(null);
    setProfile(null);
    setAccessToken(null);
    clearSession();
    setSessionNotice(null);
    // Don't let One Tap sign them straight back in after a deliberate sign-out.
    window.google?.accounts?.id?.disableAutoSelect?.();
  }

  return {
    googleStatus,
    renderGoogleButton,
    idToken,
    profile,
    isSignedIn: Boolean(idToken && profile),
    accessToken,
    requestPhotosAccess,
    adoptSession,
    signOut,
    sessionNotice,
  };
}
