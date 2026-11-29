import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import { STYLE_ARCHETYPES } from "../data/styleArchetypes.js";
import { CATEGORIES } from "../data/products.js";

/**
 * ExploreStyleModal.jsx
 *
 * The Fitting Room's "Explore Your Style" guided entry point -- a
 * popup (Modal.jsx) that first asks what kind of exploration the user
 * wants, THEN shows the matching choices. Two independent `useState`
 * values (`step`, so far just "choose" | "style" | "item") are a small
 * example of a component managing its own UI-only state (which screen
 * of the popup is showing) while everything that actually DOES
 * something -- calling StyleScout, changing the category filter -- is
 * still a callback prop into FittingRoomPage.jsx, same "dumb component"
 * split as every other component here.
 *
 * "Explore by Style" reuses Inspiration's own style-archetype photos
 * (data/styleArchetypes.js) as StyleScout's reference image -- picking
 * one is a real agent call, not a hardcoded style-to-product list.
 * "Explore by Item" is just a shortcut into the existing category
 * filter below (CategoryFilter.jsx) -- no AI needed for "show me shoes".
 *
 * Props:
 *   isOpen          - boolean
 *   onClose         - () => void
 *   onPickArchetype - (archetype) => void -- one of STYLE_ARCHETYPES
 *   onPickItem      - (category: string) => void -- one of CATEGORIES
 *   isSignedIn      - boolean -- "Explore by Style" needs a real,
 *                     billed StyleScout call, same sign-in gate as the
 *                     rest of the AI features
 */
export default function ExploreStyleModal({ isOpen, onClose, onPickArchetype, onPickItem, isSignedIn }) {
  const [step, setStep] = useState("choose");

  // Reset back to the first screen every time the popup is OPENED, not
  // every time it's closed -- it can close two different ways (the X/
  // backdrop, handled right here, or FittingRoomPage closing it itself
  // right after onPickArchetype/onPickItem fires, which this component
  // has no hook into) and resetting on open covers both correctly.
  useEffect(() => {
    if (isOpen) setStep("choose");
  }, [isOpen]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Explore Your Style" size="lg">
      {step === "choose" && (
        <>
          <p className="explore-style-subtitle">What are you looking for?</p>
          <div className="explore-style-choice-grid">
            <button type="button" className="explore-style-choice" onClick={() => setStep("style")}>
              <span className="explore-style-choice-title">Explore by Style</span>
              <span className="explore-style-choice-desc">
                Coastal, minimalist, quiet luxury — start from a look you're drawn to.
              </span>
            </button>
            <button type="button" className="explore-style-choice" onClick={() => setStep("item")}>
              <span className="explore-style-choice-title">Explore by Item</span>
              <span className="explore-style-choice-desc">Tops, outerwear, dresses, bottoms, shoes.</span>
            </button>
          </div>
        </>
      )}

      {step === "style" && (
        <>
          <button type="button" className="explore-style-back" onClick={() => setStep("choose")}>
            ← Back
          </button>
          <p className="explore-style-subtitle">Pick a style that's close to what you're after.</p>

          {!isSignedIn && (
            <p className="add-styles-hint">Sign in to let StyleScout find matches for a style you pick.</p>
          )}

          <div className="explore-style-archetype-grid">
            {STYLE_ARCHETYPES.map((archetype) => (
              <div className="explore-style-archetype-tile" key={archetype.slug}>
                <button
                  type="button"
                  className="explore-style-archetype-button"
                  onClick={() => onPickArchetype(archetype)}
                  disabled={!isSignedIn}
                >
                  <img src={archetype.img} alt={archetype.title} />
                  <span className="explore-style-archetype-title">{archetype.title}</span>
                </button>
                <a
                  className="explore-style-archetype-link"
                  href={`/inspiration.html?category=${archetype.slug}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View in Inspiration
                </a>
              </div>
            ))}
          </div>
        </>
      )}

      {step === "item" && (
        <>
          <button type="button" className="explore-style-back" onClick={() => setStep("choose")}>
            ← Back
          </button>
          <p className="explore-style-subtitle">What kind of piece?</p>
          <div className="explore-style-item-grid">
            {CATEGORIES.filter((category) => category !== "All").map((category) => (
              <button
                type="button"
                key={category}
                className="explore-style-choice explore-style-item-choice"
                onClick={() => onPickItem(category)}
              >
                {category}
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
