import { useState } from "react";
import Modal from "./Modal.jsx";
import StyleRequestRecorder from "./StyleRequestRecorder.jsx";

/**
 * AddStylesModal.jsx
 *
 * The Fitting Room's "+ Add more Styles" popup -- a nested-in-the-page
 * modal (Modal.jsx), not a separate window. Lets the user describe what
 * they're looking for two ways:
 *
 *   1. Type it -- a plain text input, always available (no sign-in
 *      required). The typed text filters the product grid client-side
 *      right away, AND -- if signed in -- is sent to Gemini
 *      (POST /api/audio/parse-text, via services/styleRequestService.js)
 *      to extract the same structured styleRequest the voice path
 *      produces, which can immediately feed "Generate Looks" below.
 *   2. Say it -- reuses StyleRequestRecorder (the exact same component
 *      and underlying useVoiceRecorder hook the "Get AI Style
 *      Recommendations" section already uses at the bottom of the
 *      page), so there's only ever one real voice-recording feature,
 *      not two competing ones.
 *
 * All the actual logic (what happens with the typed text / the parsed
 * voice result) lives in FittingRoomPage.jsx -- this component only
 * collects the input and calls back up, same "dumb component" pattern
 * as ProductCard.jsx.
 *
 * Props:
 *   isOpen        - boolean
 *   onClose       - () => void
 *   onTextSubmit  - (text: string) => void
 *   recorder      - the useVoiceRecorder() object (shared with the
 *                   bottom section, so there's one recording in flight
 *                   at a time, never two)
 *   idToken       - needed by StyleRequestRecorder to call the backend
 *   isSignedIn    - boolean -- voice search needs a real, billed Gemini
 *                   call, same sign-in gate as everywhere else it's used
 *   onVoiceParsed - (styleRequest) => void
 */
export default function AddStylesModal({ isOpen, onClose, onTextSubmit, recorder, idToken, isSignedIn, onVoiceParsed }) {
  const [text, setText] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onTextSubmit(trimmed);
    setText("");
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add more Styles" size="md">
      <p className="add-styles-subtitle">Tell us what you're looking for — type it or say it out loud.</p>

      <form className="add-styles-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="add-styles-input"
          placeholder='e.g. "something for a beach wedding"'
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label="Describe what you're looking for"
        />
        <button type="submit" className="btn-fitted btn-dark w-100" disabled={!text.trim()}>
          Search
        </button>
      </form>

      <p className="add-styles-hint">
        Shows real products from Google Shopping and filters Fitted's rack.
        {!isSignedIn && " Sign in to also get AI-curated looks built from this."}
      </p>

      <div className="add-styles-divider">
        <span>or</span>
      </div>

      {isSignedIn ? (
        <StyleRequestRecorder recorder={recorder} idToken={idToken} onParsed={onVoiceParsed} />
      ) : (
        <p className="add-styles-hint">Sign in to search by voice.</p>
      )}
    </Modal>
  );
}
