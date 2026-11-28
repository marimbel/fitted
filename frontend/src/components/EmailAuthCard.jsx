import { useState } from "react";
import { isFirebaseConfigured } from "../config/firebaseClient.js";
import { createEmailAccount, signInWithEmail, describeAuthError } from "../services/emailAuthService.js";
import { trackEvent } from "../services/analytics.js";
import { logEvent, logError } from "../services/logger.js";

/**
 * EmailAuthCard.jsx
 *
 * Fitted's second REAL way to sign in: an email + password account,
 * created and checked by Firebase Authentication (see
 * services/emailAuthService.js for exactly what goes where).
 *
 * One card, two modes -- the `mode` state switches between "signIn"
 * (email + password) and "create" (name, username, email, password).
 * The inputs are controlled components kept in this component's own
 * state: nothing outside needs each keystroke, only the outcome.
 *
 * Not to be confused with LoginForm.jsx / RegisterForm.jsx further
 * down the Login page: those are the Project 1 demo forms, which by
 * design never contact a server. This card does.
 *
 * Props:
 *   onSignedIn - ({ idToken, profile, message }) => void, called once
 *                an account was created or signed in to. LoginApp hands
 *                this to useGoogleAuth's adoptSession so the sign-in is
 *                remembered across pages like a Google one.
 */
export default function EmailAuthCard({ onSignedIn }) {
  const [mode, setMode] = useState("signIn"); // "signIn" | "create"
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const isCreating = mode === "create";

  async function handleSubmit(event) {
    event.preventDefault(); // stay on the page -- this form talks to Firebase with JavaScript, not a page reload
    setErrorMessage("");
    setIsWorking(true);
    try {
      const result = isCreating
        ? await createEmailAccount({ name, username, email, password })
        : await signInWithEmail({ email, password });

      trackEvent({ category: "Auth", action: isCreating ? "Created Account" : "Signed In", label: "Email + Password" });
      logEvent(isCreating ? "email_account_created" : "email_sign_in_succeeded", { uid: result.profile?.uid });
      setPassword(""); // don't keep the password in memory once it's been used
      onSignedIn(result);
    } catch (err) {
      setErrorMessage(describeAuthError(err));
      logError(isCreating ? "email_account_create_failed" : "email_sign_in_failed", err);
    } finally {
      setIsWorking(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setErrorMessage("");
  }

  if (!isFirebaseConfigured) {
    return (
      <div className="auth-card email-auth-card">
        <h2 className="h5">Sign in with email</h2>
        <p className="auth-subtext mb-0">
          Email sign-in isn't set up on this copy of the site yet (the Firebase settings are missing).
          Use Google sign-in above.
        </p>
      </div>
    );
  }

  return (
    <div className="auth-card email-auth-card">
      <h2 className="h5">{isCreating ? "Create your Fitted account" : "Sign in with email"}</h2>
      <p className="auth-subtext">
        {isCreating
          ? "Your password is stored securely by Firebase Authentication — Fitted never sees it."
          : "Use the email and password you signed up with."}
      </p>

      <form onSubmit={handleSubmit}>
        {isCreating && (
          <>
            <div className="mb-3">
              <label htmlFor="emailAuthName" className="form-label">
                Name
              </label>
              <input
                id="emailAuthName"
                type="text"
                className="form-control fitted-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                maxLength={60}
                required
              />
            </div>
            <div className="mb-3">
              <label htmlFor="emailAuthUsername" className="form-label">
                Username
              </label>
              <input
                id="emailAuthUsername"
                type="text"
                className="form-control fitted-input"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                maxLength={30}
                required
              />
            </div>
          </>
        )}

        <div className="mb-3">
          <label htmlFor="emailAuthEmail" className="form-label">
            Email
          </label>
          <input
            id="emailAuthEmail"
            type="email"
            className="form-control fitted-input"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </div>

        <div className="mb-3">
          <label htmlFor="emailAuthPassword" className="form-label">
            Password
          </label>
          <input
            id="emailAuthPassword"
            type="password"
            className="form-control fitted-input"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={isCreating ? "new-password" : "current-password"}
            minLength={6}
            required
          />
          {isCreating && <div className="form-text">At least 6 characters.</div>}
        </div>

        {errorMessage && (
          <p className="email-auth-error" role="alert">
            {errorMessage}
          </p>
        )}

        <button type="submit" className="btn-fitted btn-dark w-100 mb-3" disabled={isWorking}>
          {isWorking ? "One moment…" : isCreating ? "Create Account" : "Sign In"}
        </button>
      </form>

      <button
        type="button"
        className="email-auth-switch"
        onClick={() => switchMode(isCreating ? "signIn" : "create")}
      >
        {isCreating ? "Already have an account? Sign in" : "New to Fitted? Create an account"}
      </button>
    </div>
  );
}
