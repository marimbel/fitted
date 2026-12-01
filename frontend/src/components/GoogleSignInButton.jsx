import { useEffect, useRef, useState } from "react";

/**
 * GoogleSignInButton.jsx
 *
 * Shows a Fitted-styled "Sign in with Google" button. Clicking it pops
 * open a small modal with Google's own official sign-in button inside
 * (drawn into this component's own ref by useGoogleAuth.js) -- Google's button is
 * what actually starts the sign-in flow (it opens its own OAuth popup
 * when clicked), this component just keeps it out of the page's normal
 * flow until the user asks for it, instead of a wide embedded Google
 * widget sitting inline in the layout.
 *
 * Each instance keeps its OWN ref and asks useGoogleAuth to draw
 * Google's button into it every time the modal opens (and Google's
 * script is ready). Drawing on open -- instead of once on page load --
 * means the button is never drawn into a hidden (display:none) box, and
 * it works on every page that has a sign-in button.
 *
 * Once signed in (and once Photos access is granted/declined), the
 * same panel instead shows who's signed in and a sign-out button.
 *
 * Props:
 *   auth - the whole object returned by useGoogleAuth()
 */
export default function GoogleSignInButton({ auth }) {
  const { googleStatus, renderGoogleButton, isSignedIn, profile, accessToken, requestPhotosAccess, signOut, sessionNotice } = auth;
  const [isOpen, setIsOpen] = useState(false);
  const googleButtonRef = useRef(null);

  // Draw Google's button whenever the modal opens (or Google's script
  // finishes loading while it is already open).
  useEffect(() => {
    if (isOpen) renderGoogleButton(googleButtonRef.current);
  }, [isOpen, renderGoogleButton]);

  // Close the modal automatically once sign-in actually succeeds, so
  // the user doesn't have to dismiss it themselves after choosing an
  // account in Google's popup.
  useEffect(() => {
    if (isSignedIn) setIsOpen(false);
  }, [isSignedIn]);

  return (
    <div className="google-auth-panel">
      {!isSignedIn ? (
        <>
          {sessionNotice && (
            <p className="google-auth-modal-note" role="status">
              {sessionNotice}
            </p>
          )}
          <button type="button" className="btn-fitted btn-dark w-100" onClick={() => setIsOpen(true)}>
            Sign in with Google
          </button>

          <div
            className={`google-auth-modal-backdrop${isOpen ? " is-open" : ""}`}
            onClick={() => setIsOpen(false)}
            aria-hidden={!isOpen}
          >
            <div className="google-auth-modal" onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                className="google-auth-modal-close"
                onClick={() => setIsOpen(false)}
                aria-label="Close"
              >
                ×
              </button>
              <p className="google-auth-modal-title">Sign in to Fitted</p>
              <div ref={googleButtonRef} className="google-auth-button-slot"></div>
              {googleStatus === "loading" && <p className="google-auth-modal-note">Loading Google sign-in…</p>}
              {googleStatus === "failed" && (
                <p className="google-auth-modal-note">
                  Google sign-in couldn't load. Turn off ad or tracker blockers for this site, then reload.
                </p>
              )}
              {googleStatus === "no-client-id" && (
                <p className="google-auth-modal-note">Google sign-in isn't configured for this build.</p>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="google-auth-signed-in">
          <p className="google-auth-profile">
            Signed in as <strong>{profile?.name || profile?.email}</strong>
          </p>
          <div className="google-auth-actions">
            {!accessToken && (
              <button type="button" className="btn-fitted btn-outline btn-sm" onClick={requestPhotosAccess}>
                Grant Google Photos access
              </button>
            )}
            <button type="button" className="btn-fitted btn-outline btn-sm" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
