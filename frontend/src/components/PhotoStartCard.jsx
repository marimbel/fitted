import { useRef, useState } from "react";
import { trackEvent } from "../services/analytics.js";

/**
 * PhotoStartCard.jsx
 *
 * What the Fitting Room shows before the shopper has picked a photo:
 * "Step 01 · Start with a photo", with two clear choices --
 *
 *   1. Upload from your device -- a hidden <input type="file">, opened by
 *      the card (useRef holds the input so the card can click it). The
 *      file is read in the browser with FileReader into a data URL; it is
 *      only sent to the server later, when they press "Try It On".
 *      A photo can also be dragged and dropped onto the card.
 *   2. Import from Google Photos -- opens a popup (GooglePhotosModal) to
 *      sign in, allow access and choose photos with Google's Photos Picker.
 *   (Not signed in, a third link offers Fitted's sample models.)
 *
 * Below the choices, an empty preview says where the photo will appear,
 * with tips for a photo that works well for virtual try-on.
 *
 * Props:
 *   onPhotoSelected(dataUrl)  - same callback PhotoUploader uses
 *   onOpenGooglePhotos()      - opens the Google Photos popup
 *   onUseSampleModel()        - optional; opens the sample-model picker
 */
const MAX_BYTES = 10 * 1024 * 1024;

export default function PhotoStartCard({ onPhotoSelected, onOpenGooglePhotos, onUseSampleModel }) {
  const fileInputRef = useRef(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState(null);

  // Shared by the file picker and drag-and-drop.
  function readFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("That file isn't an image. Use a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("That photo is over 10 MB. Try a smaller one.");
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      onPhotoSelected(reader.result);
      trackEvent({ category: "Engagement", action: "Uploaded Photo", label: "Start card" });
    };
    reader.readAsDataURL(file);
  }

  return (
    <section
      className={`photo-start${isDragOver ? " is-drag-over" : ""}`}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return; // product cards use their own drop
        event.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(event) => {
        if (!event.dataTransfer.files?.length) return;
        event.preventDefault();
        setIsDragOver(false);
        readFile(event.dataTransfer.files[0]);
      }}
    >
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        ref={fileInputRef}
        hidden
        aria-hidden="true"
        onChange={(event) => readFile(event.target.files?.[0])}
      />

      <div className="photo-start-top">
        <p className="eyebrow mb-0">Step 01 · Start with a photo</p>
        <span className="photo-start-badge">Photo required</span>
      </div>
      <h2 className="photo-start-title">Choose the photo you want to try on.</h2>
      <p className="photo-start-sub">Use a photo from your computer or from Google Photos.</p>

      <div className="photo-start-options">
        <button type="button" className="photo-option" onClick={() => fileInputRef.current?.click()}>
          <span className="photo-option-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4" />
              <path d="M7 9l5-5 5 5" />
              <path d="M4 20h16" />
            </svg>
          </span>
          <span className="photo-option-title">Upload from your device</span>
          <span className="photo-option-meta">JPG, PNG or WebP · up to 10 MB</span>
          <span className="photo-option-link">Choose a file →</span>
        </button>

        <button type="button" className="photo-option" onClick={onOpenGooglePhotos}>
          <span className="photo-option-icon photo-option-icon-g" aria-hidden="true">G</span>
          <span className="photo-option-title">Import from Google Photos</span>
          <span className="photo-option-meta">Choose only the photos you want to use.</span>
          <span className="photo-option-link">Import from Google →</span>
        </button>
      </div>

      {onUseSampleModel && (
        <p className="photo-start-sample">
          No photo handy?{" "}
          <button type="button" className="photo-start-sample-link" onClick={onUseSampleModel}>
            Try clothes on a sample model
          </button>{" "}
          — no sign-in needed.
        </p>
      )}

      {error && <p className="style-request-error mb-0">{error}</p>}
      <p className="photo-start-note">
        Your photo stays in your browser until you press Try It On. Google Photos access is limited to the photos you pick. See the{" "}
        <a href="/privacy.html">Privacy Policy</a>.
      </p>

      <div className="photo-start-preview">
        <div className="photo-start-frame">
          <span className="photo-start-frame-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <circle cx="9" cy="10" r="2" />
              <path d="M21 16l-5-5-9 9" />
            </svg>
          </span>
          <p className="photo-start-frame-title">Your photo will appear here</p>
          <p className="photo-start-frame-sub">Or drop a photo anywhere on this card.</p>
        </div>
        <div className="photo-start-tips">
          <p className="eyebrow">Your starting point</p>
          <p className="photo-start-tips-title">Nothing selected yet</p>
          <ul>
            <li>Stand facing the camera, arms relaxed</li>
            <li>Good light and a plain background</li>
            <li>Your whole outfit in the frame</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
