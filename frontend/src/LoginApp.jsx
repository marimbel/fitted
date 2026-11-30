import { useState } from "react";
import SiteFooter from "./components/SiteFooter.jsx";
import Navbar from "./components/Navbar.jsx";
import LoginForm from "./components/LoginForm.jsx";
import RegisterForm from "./components/RegisterForm.jsx";
import GoogleSignInButton from "./components/GoogleSignInButton.jsx";
import EmailAuthCard from "./components/EmailAuthCard.jsx";
import { useGoogleAuth } from "./hooks/useGoogleAuth.js";

/**
 * LoginApp.jsx
 *
 * Root component for the Login page. Three sign-in experiences live
 * here -- two real ones, and the Project 1 demo, intentionally kept
 * apart:
 *
 *   1. Google Sign-In (useGoogleAuth, same hook the Fitting Room uses)
 *      -- real authentication. Signing in here is saved to
 *      localStorage (see services/authSession.js) so it's already
 *      active when the user navigates to Try Fitted, without having
 *      to sign in a second time.
 *   2. Email + password (EmailAuthCard.jsx) -- also real: Firebase
 *      Authentication creates the account and keeps the (hashed)
 *      password, the backend saves the profile in Firestore. A
 *      successful sign-in is handed to the SAME session as Google's
 *      (auth.adoptSession), so the rest of the site treats both alike.
 *   3. The simulated username/password + Create Account flow below
 *      them -- a Project 1 course requirement, never connected to a
 *      real backend on purpose (see the state notes below). Kept
 *      exactly as originally built so that graded behavior doesn't
 *      change.
 *
 *   - `username` / `password`   -> the LOGIN form's controlled values
 *   - `isRegistering`           -> whether the "Create Account" panel is shown
 *   - `statusMessage`           -> a small inline note (e.g. after "Sign In")
 *
 * The key requirement for the simulated flow: when the registration
 * form is submitted, we do NOT send it anywhere (no backend exists in
 * Project 1). Instead we:
 *   1. hide the registration form,
 *   2. copy the new account's username/password into the LOGIN form's
 *      state, so the fields the user just filled in on the right
 *      immediately reappear, pre-filled, on the left.
 */
export default function LoginApp() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  // The backend's answer after a real email sign-up ("User account
  // created"), shown once in the signed-in card.
  const [accountMessage, setAccountMessage] = useState("");

  // Fitted's real authentication -- independent of the simulated form
  // below. A session saved here (or restored from an earlier sign-in
  // on another page) is what Try Fitted's Google Sign-In panel reads
  // too, via the same localStorage-backed session in authSession.js.
  const auth = useGoogleAuth();

  // A real email + password sign-in/sign-up finished (EmailAuthCard):
  // make it the site-wide session, exactly like a Google sign-in.
  function handleEmailSignedIn({ idToken, profile, message }) {
    auth.adoptSession({ idToken, profile });
    setAccountMessage(message === "User account created" ? "User account created — you're signed in." : "");
  }

  function handleAccountCreated(newAccount) {
    // Copy the freshly "created" credentials into the login form's state.
    setUsername(newAccount.username);
    setPassword(newAccount.password);

    // Hide the registration form and return to the single login form.
    setIsRegistering(false);

    setStatusMessage(`Account created for ${newAccount.name}. Your details have been filled in below.`);
  }

  function handleLoginSubmit() {
    // No real authentication exists yet in Project 1 — this simply
    // confirms the form works. PROJECT 2: replace with a real request
    // to an authentication API.
    setStatusMessage(username ? `Welcome back, ${username}. (Sign-in isn't connected yet.)` : "Enter a username and password to continue.");
  }

  return (
    <div>
      <Navbar activePage="login" />

      <div className="container-fitted auth-shell">
        {/* ---- Real authentication. This first card is the Google
             sign-in button while signed out, and the "who's signed in /
             sign out" panel once signed in (by either method). ---- */}
        <div className="auth-card google-auth-card">
          <h2 className="h5">{auth.isSignedIn ? "You're signed in" : "Sign in with Google"}</h2>
          <p className="auth-subtext">
            {auth.isSignedIn
              ? accountMessage || "Your sign-in carries over to Try Fitted automatically."
              : "Used to save your looks and connect Google Photos in the Fitting Room. Carries over automatically once you're signed in here."}
          </p>
          <GoogleSignInButton auth={auth} />
          {auth.isSignedIn && (
            <a href="/app.html" className="btn-fitted btn-dark w-100 mt-3">
              Continue to Try Fitted →
            </a>
          )}
        </div>

        {/* ---- Real authentication, option 2: email + password. Only
             offered while signed out. ---- */}
        {!auth.isSignedIn && (
          <>
            <div className="auth-divider">
              <span>or with email</span>
            </div>
            <EmailAuthCard onSignedIn={handleEmailSignedIn} />
          </>
        )}

        <div className="auth-divider">
          <span>Project 1 demo login</span>
        </div>

        {/* ---- Simulated login/register flow: a Project 1 course requirement,
             intentionally not connected to a backend. See the component doc
             comment above for exactly why. ---- */}
        <div className={`auth-layout${isRegistering ? " is-registering" : ""}`}>
          <LoginForm
            username={username}
            password={password}
            onUsernameChange={setUsername}
            onPasswordChange={setPassword}
            onSubmit={handleLoginSubmit}
            onShowRegister={() => {
              setIsRegistering(true);
              setStatusMessage("");
            }}
          />

          {/* The registration panel only renders while isRegistering is true.
              Because it appears to the RIGHT of the login form in the same
              flex/grid row, and the two forms share the .auth-layout
              container, this satisfies the "display to the right on
              desktop" requirement while still stacking naturally on
              mobile widths (see login.css). */}
          {isRegistering && (
            <RegisterForm onAccountCreated={handleAccountCreated} onCancel={() => setIsRegistering(false)} />
          )}
        </div>

        {statusMessage && <div className="auth-status-message">{statusMessage}</div>}
      </div>
      <SiteFooter />
    </div>
  );
}
