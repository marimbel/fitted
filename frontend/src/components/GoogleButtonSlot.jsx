import { useEffect, useRef } from "react";

/**
 * GoogleButtonSlot.jsx
 *
 * Draws Google's official "Sign in with Google" button into a box --
 * the same thing GoogleSignInButton's modal does, pulled out so other
 * popups (Google Photo Library, "Sign in to try it on") can show it
 * directly. useGoogleAuth's renderGoogleButton() does the drawing; it is
 * called again whenever `isVisible` turns true, so the button is never
 * drawn into a hidden box.
 *
 * Props: auth, isVisible
 */
export default function GoogleButtonSlot({ auth, isVisible = true }) {
  const slotRef = useRef(null);
  useEffect(() => {
    if (isVisible && !auth.isSignedIn) auth.renderGoogleButton(slotRef.current);
  }, [isVisible, auth.isSignedIn, auth.renderGoogleButton]);

  return (
    <>
      <div ref={slotRef} className="google-auth-button-slot"></div>
      {auth.googleStatus === "loading" && <p className="google-auth-modal-note">Loading Google sign-in…</p>}
      {auth.googleStatus === "failed" && (
        <p className="google-auth-modal-note">
          Google sign-in couldn't load. Turn off ad or tracker blockers for this site, then reload.
        </p>
      )}
    </>
  );
}
