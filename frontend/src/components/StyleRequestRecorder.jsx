/**
 * StyleRequestRecorder.jsx
 *
 * Record a spoken style request, listen back, then send it to Gemini. The
 * user can delete it or record again before anything is sent; the parsed
 * style request shows below once Gemini responds.
 *
 * Props:
 *   recorder - the object returned by useVoiceRecorder()
 *   idToken  - needed to call the backend when the recording is submitted
 *   onParsed - (styleRequest | null) => void; null when the result is discarded
 *   variant  - "button" (default: a full-width button) or "mic" (the
 *              Fitting Room's round brown microphone with a title above it)
 *   onNeedSignIn - optional: when given, pressing the mic calls this
 *              instead of recording (used while the user isn't signed in)
 */

// Microphone icon (Font Awesome "microphone", MIT) as inline SVG, so the
// app doesn't need an icon library for one glyph.
function MicIcon() {
  return (
    <svg viewBox="0 0 352 512" width="22" height="30" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M176 352c53 0 96-43 96-96V96c0-53-43-96-96-96S80 43 80 96v160c0 53 43 96 96 96zm160-160h-16c-8.8 0-16 7.2-16 16v48c0 74.8-64.5 134.8-140.8 127.4C96.7 376.9 48 317.1 48 250.3V208c0-8.8-7.2-16-16-16H16c-8.8 0-16 7.2-16 16v40.2c0 89.6 64 169.6 152 181.7V464H96c-8.8 0-16 7.2-16 16v16c0 8.8 7.2 16 16 16h160c8.8 0 16-7.2 16-16v-16c0-8.8-7.2-16-16-16h-56v-33.8C285.7 418.5 352 344.9 352 256v-48c0-8.8-7.2-16-16-16z"
      />
    </svg>
  );
}
import GeminiCallDetails from "./GeminiCallDetails.jsx";
import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 60;
// Reassuring reminders repeat while the single Gemini request is running.
const PROCESSING_MESSAGES = [
  "Your request is being processed…",
  "Thanks for your patience…",
  "This can take a little while…",
  "Please keep this page open…",
];

const clock = (total) => `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;

export default function StyleRequestRecorder({ recorder, idToken, onParsed, variant = "button", onNeedSignIn }) {
  const { status, seconds, styleRequest, error, audioUrl, startRecording, stopRecording, submitRecording, deleteRecording } = recorder;
  const isRecording = status === "recording";
  const requesting = status === "requesting";
  const busy = status === "preparing" || status === "parsing";
  const lastReportedRef = useRef(null);
  const [messageIndex, setMessageIndex] = useState(0);

  useEffect(() => {
    // Tell the parent page whenever the parsed result appears or is discarded.
    if (styleRequest !== lastReportedRef.current) {
      lastReportedRef.current = styleRequest;
      onParsed?.(styleRequest);
    }
  }, [styleRequest, onParsed]);

  useEffect(() => {
    // Cycle the waiting reminder only while a request is in progress.
    if (!busy) {
      setMessageIndex(0);
      return undefined;
    }
    const timer = window.setInterval(() => setMessageIndex((index) => (index + 1) % PROCESSING_MESSAGES.length), 4000);
    return () => window.clearInterval(timer);
  }, [busy]);

  const micLabel = isRecording ? "Stop recording" : requesting ? "Waiting for microphone permission…" : "Record your style request";

  return (
    <div className={`style-request-recorder${variant === "mic" ? " is-mic" : ""}`}>
      {variant === "mic" && (!audioUrl || isRecording || requesting) && (
        <div className="style-mic">
          <p className="style-mic-title">Record your style request</p>
          <button
            type="button"
            className={`style-mic-button${isRecording ? " is-recording" : ""}`}
            onClick={onNeedSignIn || (isRecording ? stopRecording : startRecording)}
            disabled={requesting || busy}
            aria-label={micLabel}
            title={micLabel}
          >
            <MicIcon />
          </button>
          <p className="style-mic-hint">
            {onNeedSignIn ? "Sign in to record" : isRecording ? "Tap to stop" : "Tap to talk"}
          </p>
        </div>
      )}

      {variant !== "mic" && (!audioUrl || isRecording || requesting) && (
        <button
          type="button"
          className={`btn-fitted ${isRecording ? "btn-outline" : "btn-dark"} w-100`}
          onClick={isRecording ? stopRecording : startRecording}
          disabled={requesting || busy}
        >
          {isRecording ? "Stop recording" : requesting ? "Waiting for microphone permission…" : "Record your style request"}
        </button>
      )}

      {requesting && (
        <p className="style-request-status" role="status">
          Your browser is asking for microphone access. Choose “Allow” to start recording.
        </p>
      )}

      {isRecording && (
        <p className="style-request-status" role="status">
          Recording: {clock(seconds)} / {clock(MAX_SECONDS)}
        </p>
      )}

      {audioUrl && !isRecording && (
        <div className="style-request-review">
          <p className="style-request-status">Your recording ({clock(seconds)}) — listen back before sending it:</p>
          <audio className="style-request-audio" controls src={audioUrl} preload="metadata" />
          <div className="style-request-actions">
            {status !== "done" && (
              <button type="button" className="btn-fitted btn-dark" onClick={() => submitRecording(idToken)} disabled={busy}>
                {status === "error" ? "Try submitting again" : "Submit to Gemini"}
              </button>
            )}
            <button type="button" className="btn-fitted btn-outline" onClick={startRecording} disabled={busy}>
              Re-record
            </button>
            <button type="button" className="btn-fitted btn-outline" onClick={deleteRecording} disabled={busy}>
              Delete
            </button>
          </div>
        </div>
      )}

      {busy && (
        <div className="style-request-progress">
          <p className="style-request-status" aria-hidden="true">{PROCESSING_MESSAGES[messageIndex]}</p>
          <p className="style-request-status style-request-stage" role="status" aria-live="polite">
            Current stage: {status === "preparing" ? "Preparing your audio recording." : "Waiting for Gemini to transcribe it and extract your preferences."}
          </p>
        </div>
      )}

      {status === "error" && error && <p className="style-request-status style-request-error" role="alert">{error}</p>}

      {status === "done" && styleRequest && (
        <div className="style-request-summary">
          <p className="style-request-transcript">"{styleRequest.rawTranscript}"</p>
          <ul className="style-request-facts">
            {styleRequest.occasion && <li>Occasion: {styleRequest.occasion}</li>}
            {styleRequest.budget > 0 && <li>Budget: ${styleRequest.budget}</li>}
            {styleRequest.mustHaves?.length > 0 && <li>Must-haves: {styleRequest.mustHaves.join(", ")}</li>}
            {styleRequest.avoid?.length > 0 && <li>Avoid: {styleRequest.avoid.join(", ")}</li>}
          </ul>
          {(() => {
            const { geminiCall, ...geminiResult } = styleRequest;
            return <GeminiCallDetails call={geminiCall} result={geminiResult} title="How Gemini heard this" />;
          })()}
        </div>
      )}
    </div>
  );
}
