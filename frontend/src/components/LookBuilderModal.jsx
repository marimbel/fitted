import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import { LOOKBUILDER_PHOTOS } from "../data/lookBuilderPhotos.js";
import { GENDERS, SEASONS, SEASON_CATEGORIES, STYLE_FORMALITY } from "../data/lookBuilderTaxonomy.js";

// How many "which do you prefer" rounds the quiz asks for at most.
// Five is enough to see a preference without feeling like a chore.
const MAX_ROUNDS = 5;

// Fisher-Yates shuffle -- returns a new, randomly ordered copy so the
// quiz shows different photos (and in a different left/right order)
// every time it's opened.
function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Builds the quiz's rounds for one gender: each round is a pair of
 * example photos (data/lookBuilderPhotos.js). "Unisex" draws from
 * every photo.
 *
 * Wherever possible a round pits two DIFFERENT styles against each
 * other ("this style over the other") -- that's what makes the
 * winner tally at the end mean something. The styles take turns so a
 * style with only a few photos still gets shown; once only one style
 * has photos left, the remaining rounds compare two photos of that
 * style ("this photo over the other").
 */
function buildRounds(gender) {
  const pool = LOOKBUILDER_PHOTOS.filter(
    (photo) => gender === "Unisex" || photo.gender === gender || photo.gender === "Unisex"
  );

  // { "Streetwear": [photo, ...], "Business Casual": [...], ... }
  const photosByStyle = {};
  shuffle(pool).forEach((photo) => {
    if (!photosByStyle[photo.style]) photosByStyle[photo.style] = [];
    photosByStyle[photo.style].push(photo);
  });

  const rounds = [];
  while (rounds.length < MAX_ROUNDS) {
    const stylesLeft = Object.keys(photosByStyle).filter((style) => photosByStyle[style].length > 0);
    if (stylesLeft.length >= 2) {
      const first = stylesLeft[rounds.length % stylesLeft.length];
      const second = stylesLeft[(rounds.length + 1) % stylesLeft.length];
      rounds.push(shuffle([photosByStyle[first].pop(), photosByStyle[second].pop()]));
    } else if (stylesLeft.length === 1 && photosByStyle[stylesLeft[0]].length >= 2) {
      const onlyStyle = photosByStyle[stylesLeft[0]];
      rounds.push([onlyStyle.pop(), onlyStyle.pop()]);
    } else {
      break; // ran out of photos before MAX_ROUNDS -- a shorter quiz is fine
    }
  }
  return rounds;
}

// Used only if there were no photos to compare for the chosen gender
// (so no winners to tally) -- the quiz still finishes sensibly.
const FALLBACK_STYLE = "Casual";

// The style whose photos won the most rounds. On a tie, the style
// that reached that count first wins (Object.keys keeps insertion
// order, i.e. the order the styles were first picked in).
function preferredStyleOf(likedPhotos) {
  if (likedPhotos.length === 0) return FALLBACK_STYLE;
  const wins = {};
  likedPhotos.forEach((photo) => {
    wins[photo.style] = (wins[photo.style] || 0) + 1;
  });
  return Object.keys(wins).reduce((best, style) => (wins[style] > wins[best] ? style : best));
}

// Turns the quiz's answers into the same styleRequest shape Gemini
// returns from a recorded or typed request (styleRequestSchema in
// backend/agents/schemas.js) -- so FittingRoomPage can hand it
// straight to handleGenerateLooks and the REAL agent pipeline
// (agents/orchestrator.js: StyleAnalyst -> LookBuilder <-> LookCritic)
// with no special case for "a quiz built this one". There is no AI
// call in this function -- it's a plain, readable translation of the
// answers into that shape.
function buildStyleRequest({ gender, style, season, category }) {
  const lookingFor = category ? `, looking for ${category.toLowerCase()}` : "";
  return {
    rawTranscript: `LookBuilder quiz: ${gender}, prefers ${style} style, dressing for ${season}${lookingFor}.`,
    occasion: style,
    budget: 0, // not asked by the quiz -- same "0 means not mentioned" convention the schema uses
    mustHaves: category ? [`${style} style`, category] : [`${style} style`],
    avoid: [],
    formality: STYLE_FORMALITY[style] || 3,
    weather: season,
  };
}

/**
 * LookBuilderModal.jsx
 *
 * "Build a style from a series of photos you prefer over others" --
 * the photo-quiz way into the LookBuilder agent (the backend's agent
 * pipeline in agents/orchestrator.js already has an agent literally
 * named LookBuilder; typing or recording a request is the other way
 * in). It's a popup nested in the page (Modal.jsx), never a new
 * window or tab.
 *
 * Four steps, each one a value of the `step` state below:
 *   "gender"   - Men / Women / Unisex
 *   "compare"  - up to MAX_ROUNDS "which do you prefer?" photo pairs
 *                (buildRounds above); every winner is kept in `liked`
 *   "season"   - Winter / Spring / Summer / Fall
 *   "category" - the kind of piece for that season
 *                (data/lookBuilderTaxonomy.js), or "Surprise me"
 *
 * When the last step is answered, onComplete is called once with
 * everything the quiz learned. What happens next (closing the popup,
 * generating looks, saving the preferences) is FittingRoomPage's job,
 * same "dumb component" split every other popup here follows.
 *
 * Props:
 *   isOpen     - boolean
 *   onClose    - () => void (the X / backdrop)
 *   onComplete - ({ gender, style, season, category, catalogCategory,
 *                 likedPhotos, styleRequest }) => void
 */
export default function LookBuilderModal({ isOpen, onClose, onComplete }) {
  const [step, setStep] = useState("gender");
  const [gender, setGender] = useState(null);
  const [rounds, setRounds] = useState([]);
  const [roundIndex, setRoundIndex] = useState(0);
  const [liked, setLiked] = useState([]);
  const [season, setSeason] = useState(null);

  // Start over every time the popup is OPENED rather than on every way
  // it can close -- a finished quiz is closed by the parent (after
  // onComplete), which this component has no hook into.
  useEffect(() => {
    if (isOpen) {
      setStep("gender");
      setGender(null);
      setRounds([]);
      setRoundIndex(0);
      setLiked([]);
      setSeason(null);
    }
  }, [isOpen]);

  function handlePickGender(value) {
    const newRounds = buildRounds(value);
    setGender(value);
    setRounds(newRounds);
    setRoundIndex(0);
    setLiked([]);
    // No example photos for this choice -> skip straight to the season
    // question instead of showing an empty comparison screen.
    setStep(newRounds.length > 0 ? "compare" : "season");
  }

  // Keeps this round's winner and moves to the next pair, or on to the
  // season question once the last pair has been answered.
  function handlePickPhoto(winner) {
    setLiked([...liked, winner]);
    if (roundIndex + 1 >= rounds.length) {
      setStep("season");
    } else {
      setRoundIndex(roundIndex + 1);
    }
  }

  function handlePickSeason(value) {
    setSeason(value);
    setStep("category");
  }

  // The last answer. `choice` is one of SEASON_CATEGORIES[season], or
  // null for "Surprise me".
  function handlePickCategory(choice) {
    const style = preferredStyleOf(liked);
    const category = choice ? choice.label : null;
    onComplete({
      gender,
      style,
      season,
      category,
      catalogCategory: choice ? choice.catalogCategory : null,
      likedPhotos: liked,
      styleRequest: buildStyleRequest({ gender, style, season, category }),
    });
  }

  const currentRound = rounds[roundIndex];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="LookBuilder" size="lg">
      {step === "gender" && (
        <>
          <p className="explore-style-subtitle">
            Pick the photos you like better and LookBuilder works out your style. First — who are we
            building this look for?
          </p>
          <div className="explore-style-item-grid">
            {GENDERS.map((value) => (
              <button
                type="button"
                key={value}
                className="explore-style-choice explore-style-item-choice"
                onClick={() => handlePickGender(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </>
      )}

      {step === "compare" && currentRound && (
        <>
          <button type="button" className="explore-style-back" onClick={() => setStep("gender")}>
            ← Start over
          </button>
          <p className="lookbuilder-progress">
            {roundIndex + 1} of {rounds.length} — which do you prefer?
          </p>
          <div className="lookbuilder-pair-grid">
            {currentRound.map((photo) => (
              <button
                type="button"
                key={photo.id}
                className="lookbuilder-pair-choice"
                onClick={() => handlePickPhoto(photo)}
                aria-label={`Prefer this ${photo.style} look`}
              >
                <img src={photo.src} alt={`${photo.style} look`} />
                <span className="lookbuilder-pair-cta">I prefer this</span>
              </button>
            ))}
          </div>
        </>
      )}

      {step === "season" && (
        <>
          <p className="explore-style-subtitle">
            You lean <strong>{preferredStyleOf(liked)}</strong>. Which season are we dressing for?
          </p>
          <div className="explore-style-item-grid">
            {SEASONS.map((value) => (
              <button
                type="button"
                key={value}
                className="explore-style-choice explore-style-item-choice"
                onClick={() => handlePickSeason(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </>
      )}

      {step === "category" && (
        <>
          <button type="button" className="explore-style-back" onClick={() => setStep("season")}>
            ← Back
          </button>
          <p className="explore-style-subtitle">What are you looking for this {season.toLowerCase()}?</p>
          <div className="explore-style-item-grid">
            {SEASON_CATEGORIES[season].map((choice) => (
              <button
                type="button"
                key={choice.label}
                className="explore-style-choice explore-style-item-choice"
                onClick={() => handlePickCategory(choice)}
              >
                {choice.label}
              </button>
            ))}
            <button
              type="button"
              className="explore-style-choice explore-style-item-choice"
              onClick={() => handlePickCategory(null)}
            >
              Surprise me
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
