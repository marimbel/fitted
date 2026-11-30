import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import StyleRequestRecorder from "./StyleRequestRecorder.jsx";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder.js";
import { LOOKBUILDER_PHOTOS } from "../data/lookBuilderPhotos.js";
import {
  GENDERS,
  OCCASIONS,
  BUDGETS,
  COLORS,
  FABRICS,
  FITS,
  LOOKBUILDER_SEASONS,
  AVOIDS,
  PIECES,
} from "../data/lookBuilderTaxonomy.js";

/**
 * LookBuilderModal.jsx
 *
 * LookBuilder asks the shopper a few quick questions, one at a time, and
 * turns the answers into a style request for the agent pipeline
 * (agents/orchestrator.js). Every question can be answered by tapping a
 * choice, OR by talking: "Prefer to talk?" records a voice clip, Gemini
 * turns it into a structured request (POST /api/audio/parse), and the
 * answers it understood are filled in for you.
 *
 * The questions (the QUESTIONS list below; choices in lookBuilderTaxonomy.js):
 *   occasion -> who it's for -> budget -> colors -> fabrics -> fit ->
 *   season -> anything to avoid -> style photos -> kind of piece -> review
 *
 * State (all React useState):
 *   stepIndex  - which question is showing
 *   answers    - everything answered so far (one key per question)
 *   transcript - what the user said, when they used the microphone
 *
 * When the user confirms the review, onComplete is called once with the
 * answers and a ready-made styleRequest; what happens next is
 * FittingRoomPage's job (same "dumb component" split as the other popups).
 *
 * Props:
 *   isOpen     - boolean
 *   onClose    - () => void
 *   onComplete - ({ gender, style, season, category, catalogCategory,
 *                 likedPhotos, styleRequest, answers }) => void
 *   idToken    - signed-in user's token (the microphone needs sign-in)
 */

// One entry per question. `multi` questions allow several choices and a
// Skip; `optional` single questions can be skipped too.
const QUESTIONS = [
  { key: "occasion", title: "What's the occasion?", choices: OCCASIONS.map((o) => o.label) },
  { key: "gender", title: "Who are we styling?", choices: GENDERS },
  { key: "budget", title: "What's your budget for the look?", choices: BUDGETS.map((b) => b.label) },
  { key: "colors", title: "Colors you love?", choices: COLORS, multi: true },
  { key: "fabrics", title: "Any fabrics you prefer?", choices: FABRICS, multi: true },
  { key: "fit", title: "How do you like things to fit?", choices: FITS, optional: true },
  { key: "season", title: "Which season is it for?", choices: LOOKBUILDER_SEASONS },
  { key: "avoid", title: "Anything to avoid?", choices: AVOIDS, multi: true },
  { key: "vibe", title: "Which of these feel like you?", photos: true, multi: true },
  { key: "piece", title: "What are you shopping for?", choices: PIECES.map((p) => p.label) },
];

const REVIEW_STEP = QUESTIONS.length;

// Up to 6 example photos, one per style, for the "vibe" question.
function vibePhotos(gender) {
  const seen = new Set();
  return LOOKBUILDER_PHOTOS.filter((photo) => !gender || gender === "Unisex" || photo.gender === gender || photo.gender === "Unisex")
    .filter((photo) => (seen.has(photo.style) ? false : seen.add(photo.style)))
    .slice(0, 6);
}

/** The style picked most often among the liked photos (null if none). */
function preferredStyle(photos) {
  if (!photos?.length) return null;
  const wins = {};
  photos.forEach((p) => (wins[p.style] = (wins[p.style] || 0) + 1));
  return Object.keys(wins).reduce((best, s) => (wins[s] > wins[best] ? s : best));
}

/** Short text of one answer for the review screen. */
function describe(answer) {
  if (answer === undefined || answer === null) return null;
  if (Array.isArray(answer)) return answer.length ? answer.map((a) => a.style || a).join(", ") : "No preference";
  return String(answer);
}

/**
 * Pure function: the answers -> the same styleRequest shape Gemini returns
 * for a spoken request (styleRequestSchema in backend/agents/schemas.js).
 * No AI call here; the agents downstream do the reasoning.
 */
export function buildStyleRequest(answers, transcript = "") {
  const occasion = answers.occasion || "Everyday";
  const budget = BUDGETS.find((b) => b.label === answers.budget)?.budget ?? answers.budgetValue ?? 0;
  const style = preferredStyle(answers.vibe);
  const mustHaves = [
    answers.gender ? `for ${answers.gender.toLowerCase()}` : "",
    answers.colors?.length ? `colors: ${answers.colors.join(", ").toLowerCase()}` : "",
    answers.fabrics?.length ? `fabric: ${answers.fabrics.join(", ").toLowerCase()}` : "",
    answers.fit ? `fit: ${answers.fit.toLowerCase()}` : "",
    style ? `${style} style` : "",
    answers.piece && answers.piece !== "A full outfit" ? answers.piece.toLowerCase() : "",
  ].filter(Boolean);
  const summary =
    `LookBuilder: ${occasion}` +
    (answers.gender ? ` for ${answers.gender.toLowerCase()}` : "") +
    (budget ? `, under $${budget}` : "") +
    (answers.colors?.length ? `, ${answers.colors.join("/").toLowerCase()}` : "") +
    (answers.season && answers.season !== "Any season" ? `, ${answers.season.toLowerCase()}` : "") +
    ".";
  return {
    rawTranscript: transcript || summary,
    occasion,
    budget,
    mustHaves,
    avoid: (answers.avoid || []).map((a) => a.toLowerCase()),
    formality: OCCASIONS.find((o) => o.label === occasion)?.formality ?? answers.formality ?? 3,
    weather: answers.season && answers.season !== "Any season" ? answers.season : "",
  };
}

/** Find which choices are mentioned in free text (for voice answers). */
function mentioned(choices, text) {
  const lower = ` ${text.toLowerCase()} `;
  return choices.filter((c) => c.toLowerCase().split(/[ /]+/).some((word) => word.length > 3 && lower.includes(word)));
}

/**
 * Pure function: a spoken request (parsed by Gemini) -> answers. Fills only
 * what the user actually said; the review screen shows the rest as
 * "not answered" so they can tap to add it.
 */
export function answersFromVoice(parsed, previous = {}) {
  const text = [parsed.rawTranscript, ...(parsed.mustHaves || [])].join(" ");
  const next = { ...previous };
  if (parsed.occasion) {
    next.occasion = OCCASIONS.find((o) => o.label.toLowerCase().includes(parsed.occasion.toLowerCase()) || parsed.occasion.toLowerCase().includes(o.label.toLowerCase().split(" ")[0]))?.label || parsed.occasion;
  }
  if (parsed.budget > 0) {
    next.budget = BUDGETS.find((b) => b.budget >= parsed.budget && b.budget > 0)?.label || "$400+";
    next.budgetValue = parsed.budget;
  }
  if (parsed.weather) next.season = LOOKBUILDER_SEASONS.find((s) => parsed.weather.toLowerCase().includes(s.toLowerCase())) || next.season;
  const gender = /\b(women|woman|her|she|female|ladies)\b/i.test(text) ? "Women" : /\b(men|man|him|he|male|guys)\b/i.test(text) ? "Men" : null;
  if (gender) next.gender = gender;
  const colors = mentioned(COLORS, text);
  if (colors.length) next.colors = colors;
  const fabrics = mentioned(FABRICS, text);
  if (fabrics.length) next.fabrics = fabrics;
  if (parsed.avoid?.length) next.avoid = parsed.avoid;
  if (parsed.formality) next.formality = parsed.formality;
  return next;
}

export default function LookBuilderModal({ isOpen, onClose, onComplete, idToken }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [transcript, setTranscript] = useState("");
  const [showMic, setShowMic] = useState(false);
  // Its own recorder instance (useVoiceRecorder is a custom hook), so the
  // Fitting Room's main microphone keeps its own recording.
  const recorder = useVoiceRecorder();

  // Start fresh every time the popup is opened.
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setAnswers({});
      setTranscript("");
      setShowMic(false);
    }
  }, [isOpen]);

  const question = QUESTIONS[stepIndex];

  // Tap handler for a single-choice question: save it and move on.
  function handlePickSingle(value) {
    setAnswers({ ...answers, [question.key]: value });
    setStepIndex(stepIndex + 1);
  }

  // Tap handler for a multi-choice question: add or remove the value.
  function handleToggleMulti(value) {
    const current = answers[question.key] || [];
    const exists = current.some((v) => (v.id || v) === (value.id || value));
    setAnswers({ ...answers, [question.key]: exists ? current.filter((v) => (v.id || v) !== (value.id || value)) : [...current, value] });
  }

  // Voice result from StyleRequestRecorder (null when a clip is discarded).
  function handleVoiceParsed(parsed) {
    if (!parsed) return;
    setTranscript(parsed.rawTranscript || "");
    setAnswers((current) => answersFromVoice(parsed, current));
    setShowMic(false);
    setStepIndex(REVIEW_STEP); // show what was understood; gaps can be filled from there
  }

  function handleFinish() {
    const pieceChoice = PIECES.find((p) => p.label === answers.piece);
    const style = preferredStyle(answers.vibe) || answers.occasion || "Everyday";
    onComplete({
      gender: answers.gender || "Unisex",
      style,
      season: answers.season || "Any season",
      category: pieceChoice && pieceChoice.catalogCategory ? pieceChoice.label : null,
      catalogCategory: pieceChoice?.catalogCategory || null,
      likedPhotos: answers.vibe || [],
      styleRequest: buildStyleRequest(answers, transcript),
      answers,
    });
  }

  const micPanel = (
    <div className="lookbuilder-voice">
      {idToken ? (
        showMic ? (
          <>
            <p className="lookbuilder-voice-hint">
              Say it in your own words, like "a date night outfit for women, under $150, black or navy, no heels."
            </p>
            <StyleRequestRecorder recorder={recorder} idToken={idToken} onParsed={handleVoiceParsed} />
          </>
        ) : (
          <button type="button" className="lookbuilder-voice-toggle" onClick={() => setShowMic(true)}>
            🎙 Prefer to talk? Tell LookBuilder what you're looking for
          </button>
        )
      ) : (
        <p className="lookbuilder-voice-hint">Sign in to answer with your voice.</p>
      )}
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="LookBuilder" size="lg">
      {stepIndex < REVIEW_STEP && question && (
        <>
          <div className="lookbuilder-top">
            {stepIndex > 0 ? (
              <button type="button" className="explore-style-back" onClick={() => setStepIndex(stepIndex - 1)}>
                ← Back
              </button>
            ) : (
              <span />
            )}
            <p className="lookbuilder-progress">
              {stepIndex + 1} of {QUESTIONS.length}
            </p>
          </div>
          <div className="lookbuilder-progress-bar" aria-hidden="true">
            <span style={{ width: `${((stepIndex + 1) / QUESTIONS.length) * 100}%` }} />
          </div>

          <h3 className="lookbuilder-question">{question.title}</h3>

          {question.photos ? (
            <div className="lookbuilder-vibe-grid">
              {vibePhotos(answers.gender).map((photo) => {
                const picked = (answers.vibe || []).some((p) => p.id === photo.id);
                return (
                  <button
                    type="button"
                    key={photo.id}
                    className={`lookbuilder-vibe${picked ? " is-picked" : ""}`}
                    aria-pressed={picked}
                    onClick={() => handleToggleMulti(photo)}
                  >
                    <img src={photo.src} alt={`${photo.style} look`} />
                    <span>{photo.style}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="lookbuilder-chips">
              {question.choices.map((choice) => {
                const picked = question.multi ? (answers[question.key] || []).includes(choice) : answers[question.key] === choice;
                return (
                  <button
                    type="button"
                    key={choice}
                    className={`lookbuilder-chip${picked ? " is-picked" : ""}`}
                    aria-pressed={picked}
                    onClick={() => (question.multi ? handleToggleMulti(choice) : handlePickSingle(choice))}
                  >
                    {choice}
                  </button>
                );
              })}
            </div>
          )}

          <div className="lookbuilder-actions">
            {(question.multi || question.optional) && (
              <button type="button" className="btn-fitted btn-outline btn-sm" onClick={() => setStepIndex(stepIndex + 1)}>
                {question.multi && (answers[question.key] || []).length ? "Next" : "Skip"}
              </button>
            )}
            {stepIndex >= 2 && (
              <button type="button" className="lookbuilder-link" onClick={() => setStepIndex(REVIEW_STEP)}>
                Skip to review
              </button>
            )}
          </div>

          {micPanel}
        </>
      )}

      {stepIndex === REVIEW_STEP && (
        <>
          <h3 className="lookbuilder-question">Here's what we'll look for</h3>
          {transcript && <p className="lookbuilder-transcript">"{transcript}"</p>}
          <ul className="lookbuilder-review">
            {QUESTIONS.map((q, index) => (
              <li key={q.key}>
                <span className="lookbuilder-review-label">{q.title.replace("?", "")}</span>
                <button type="button" className="lookbuilder-review-value" onClick={() => setStepIndex(index)}>
                  {describe(answers[q.key]) || <em>Not answered: add</em>}
                </button>
              </li>
            ))}
          </ul>
          <div className="lookbuilder-actions">
            <button type="button" className="btn-fitted btn-dark" onClick={handleFinish}>
              Build my looks
            </button>
            <button type="button" className="btn-fitted btn-outline" onClick={() => setStepIndex(0)}>
              Start over
            </button>
          </div>
          {micPanel}
        </>
      )}
    </Modal>
  );
}
