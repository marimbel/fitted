import Modal from "./Modal.jsx";
import GoogleButtonSlot from "./GoogleButtonSlot.jsx";
import { useGooglePhotosPicker } from "../hooks/useGooglePhotosPicker.js";
import { trackEvent } from "../services/analytics.js";

/**
 * GooglePhotosModal.jsx
 *
 * "Import from Google Photos" without leaving the Fitting Room. The
 * popup walks through whichever step the shopper is on:
 *
 *   1. Sign in     - Google's sign-in button (GoogleButtonSlot)
 *   2. Allow access - asks Google for the Photos Picker permission
 *                     (auth.requestPhotosAccess, Google's own consent popup)
 *   3. Choose      - opens Google's Photos Picker; the picked photos are
 *                    analyzed by Gemini (useGooglePhotosPicker) and the
 *                    first one goes straight onto the Stage
 *
 * Photos imported earlier are shown too, so one can be reused with a click.
 *
 * Props:
 *   isOpen, onClose
 *   auth             - useGoogleAuth() object
 *   photoAnalyses    - photos imported so far (from App.jsx)
 *   onAnalysesAdded  - (analyses) => void
 *   onPhotoSelected  - (dataUrl) => void, puts a photo on the Stage
 */
const toDataUrl = (analysis) => `data:${analysis.mimeType};base64,${analysis.previewBase64}`;

export default function GooglePhotosModal({ isOpen, onClose, auth, photoAnalyses = [], onAnalysesAdded, onPhotoSelected }) {
  const picker = useGooglePhotosPicker({ idToken: auth.idToken, accessToken: auth.accessToken });
  const busy = ["opening", "waiting", "analyzing"].includes(picker.status);
  const step = !auth.isSignedIn ? 1 : !auth.accessToken ? 2 : 3;

  async function handleChoose() {
    const added = await picker.pickPhotos();
    if (added?.length) {
      onAnalysesAdded(added);
      onPhotoSelected(toDataUrl(added[0]));
      trackEvent({ category: "Social Network", action: "Imported Google Photos", label: `${added.length} photo(s)` });
      onClose();
    }
  }

  function usePhoto(analysis) {
    onPhotoSelected(toDataUrl(analysis));
    onClose();
  }

  const statusText = {
    opening: "Opening Google Photos…",
    waiting: "Pick your photos in the Google Photos window, then press Done there.",
    analyzing: "Bringing your photos in and analyzing them with Gemini…",
  }[picker.status];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Import from Google Photos" size="lg">
      <ol className="photos-steps">
        {["Sign in", "Allow access", "Choose photos"].map((label, index) => (
          <li key={label} className={index + 1 === step ? "is-current" : index + 1 < step ? "is-done" : ""}>
            <span>{index + 1 < step ? "✓" : index + 1}</span> {label}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className="photos-step-body">
          <p>Sign in with the Google account that has your photos.</p>
          <GoogleButtonSlot auth={auth} isVisible={isOpen} />
        </div>
      )}

      {step === 2 && (
        <div className="photos-step-body">
          <p>
            Allow Fitted to open the Google Photos Picker. You choose exactly which photos to share; Fitted never sees the rest of your
            library.
          </p>
          <button type="button" className="btn-fitted btn-dark btn-rounded" onClick={auth.requestPhotosAccess}>
            Allow Google Photos access
          </button>
        </div>
      )}

      {step === 3 && (
        <div className="photos-step-body">
          <p>Choose one or more photos. The first one you pick goes onto the Stage.</p>
          <button type="button" className="btn-fitted btn-dark btn-rounded" onClick={handleChoose} disabled={busy}>
            {busy ? "Working…" : "Choose photos"}
          </button>
          {statusText && (
            <p className="style-request-status">
              <span className="try-on-spinner" aria-hidden="true"></span> {statusText}
            </p>
          )}
          {picker.status === "error" && (
            <p className="style-request-error">
              {picker.error === "Timed out waiting for a photo to be picked."
                ? "No photo was picked in time. If this Google account has no photos, upload one from your computer instead."
                : picker.error}
            </p>
          )}

          {photoAnalyses.length > 0 && (
            <>
              <p className="eyebrow photos-recent-label">Imported earlier</p>
              <div className="photos-recent">
                {photoAnalyses.map((analysis, index) => (
                  <button key={analysis.id || index} type="button" className="photos-recent-item" onClick={() => usePhoto(analysis)}>
                    <img src={toDataUrl(analysis)} alt="Imported from Google Photos" />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
