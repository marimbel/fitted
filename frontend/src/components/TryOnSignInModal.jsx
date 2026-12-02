import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import GoogleButtonSlot from "./GoogleButtonSlot.jsx";
import { fetchSampleModels } from "../services/guestTryOnService.js";

/**
 * TryOnSignInModal.jsx
 *
 * Opens when someone who isn't signed in presses "Try It On" (or "Use a
 * sample model" on the start card). Two ways forward in one popup:
 *
 *   - Sign in with Google, and try clothes on your own photo, or
 *   - Try it without signing in: pick one of Fitted's sample models.
 *     The try-on runs on that model (POST /api/try-on/guest), one piece
 *     at a time, a few free tries a day.
 *
 * The model list comes from the server (GET /api/try-on/sample-models),
 * loaded the first time the popup opens.
 *
 * Props:
 *   isOpen, onClose, auth
 *   onPickModel(model) - { id, label, imageUrl }
 */
export default function TryOnSignInModal({ isOpen, onClose, auth, onPickModel }) {
  const [models, setModels] = useState([]);
  const [dailyLimit, setDailyLimit] = useState(3);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    if (!isOpen || models.length > 0) return;
    fetchSampleModels()
      .then((data) => {
        setModels(data.models);
        setDailyLimit(data.dailyLimit);
      })
      .catch((err) => setLoadError(err.message));
  }, [isOpen, models.length]);

  // Signing in from here closes the popup; the shopper can press Try It On again.
  useEffect(() => {
    if (auth.isSignedIn && isOpen) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.isSignedIn]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Try it on" size="xl">
      <div className="tryon-auth-grid">
        <section className="tryon-auth-option">
          <p className="eyebrow">Use your own photo</p>
          <p className="tryon-auth-title">Sign in with Google</p>
          <p className="tryon-auth-text">See the pieces on your own photo, layer several at once, and save your looks.</p>
          <GoogleButtonSlot auth={auth} isVisible={isOpen} />
        </section>

        <div className="tryon-auth-or" aria-hidden="true">
          <span>or</span>
        </div>

        <section className="tryon-auth-option">
          <p className="eyebrow">No account needed</p>
          <p className="tryon-auth-title">Try it without signing in</p>
          <p className="tryon-auth-text">
            Pick a model to try the first piece in your queue on. {dailyLimit} free try-ons a day, one piece at a time.
          </p>
          {loadError && <p className="style-request-error">{loadError}</p>}
          <div className="sample-models">
            {models.map((model) => (
              <button key={model.id} type="button" className="sample-model" onClick={() => onPickModel(model)} title={`Use ${model.label}`}>
                <img src={model.imageUrl} alt={model.label} loading="lazy" />
                <span>{model.label}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}
