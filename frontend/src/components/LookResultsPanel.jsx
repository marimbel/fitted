/**
 * LookResultsPanel.jsx
 *
 * Shows the result of the agent pipeline (POST /api/looks/generate):
 * the recommended looks, which rule checks each one passed or failed,
 * and the critique summary — including how many loop iterations it
 * took, which is the concrete evidence of the LookBuilder/LookCritic
 * loop actually running (useful for the Wiki's ADK screenshots page).
 *
 * Props:
 *   status  - "idle" | "loading" | "done" | "error"
 *   result  - the object returned by the backend, or null
 *   error   - error message string, or null
 *   onSaveLook - async (look) => savedLook | null (the saved look carries
 *                its Firestore id, so "+ Add to board" can appear)
 *   boards, onBoardsChange - the user's boards, for "+ Add to board"
 *   onTryLook  - (products) => void, put this look in the try-on queue
 *   shop       - optional { idToken, styleRequest, savedIds, onToggleSave }:
 *                adds "Shop this look" (real products + prices) to each look
 */
import { useState } from "react";
import { PRODUCTS } from "../data/products.js";
import ShopTheLook from "./ShopTheLook.jsx";
import { BoardPicker, boardActions } from "./ClosetBoards.jsx";

/**
 * One look's buttons. Its own component so each look keeps its own
 * "saving / saved" state (useState) -- hooks can't go inside the loop
 * below, and LookResultsPanel returns early before any hook could run.
 */
function LookActions({ look, products, onSaveLook, boards, onBoardsChange, onTryLook }) {
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const [savedId, setSavedId] = useState(null);
  const actions = boardActions(boards, onBoardsChange);

  async function handleSave() {
    setSaveState("saving");
    const saved = await onSaveLook(look);
    if (saved?.id) {
      setSavedId(saved.id);
      setSaveState("saved");
    } else {
      setSaveState("error");
    }
  }

  return (
    <div className="look-card-actions">
      <button type="button" className="btn-fitted btn-outline btn-sm" onClick={handleSave} disabled={saveState === "saving" || saveState === "saved"}>
        {saveState === "saving" ? "Saving…" : saveState === "saved" ? "✓ Saved to My Closet" : "Save to My Closet"}
      </button>
      {onTryLook && (
        <button type="button" className="btn-fitted btn-dark btn-sm" disabled={products.length === 0} onClick={() => onTryLook(products)}>
          Try this look
        </button>
      )}
      {saveState === "error" && <p className="style-request-error">Couldn't save this look. Try again.</p>}
      {saveState === "saved" && savedId && (
        <BoardPicker
          boards={boards}
          kind="look"
          id={savedId}
          onToggle={(boardId) => actions.toggle(boardId, "lookIds", savedId)}
          onCreate={(name) => actions.create(name, { listKey: "lookIds", id: savedId })}
        />
      )}
    </div>
  );
}

function productsFor(look) {
  return look.productIds.map((id) => PRODUCTS.find((product) => product.id === id)).filter(Boolean);
}

export default function LookResultsPanel({ status, result, error, onSaveLook, shop, boards = [], onBoardsChange = () => {}, onTryLook }) {
  if (status === "idle") return null;

  if (status === "loading") {
    return (
      <div className="look-results-panel">
        <div className="try-on-loading">
          <span className="try-on-spinner" aria-hidden="true"></span>
          <p>StyleAnalyst and LookBuilder are putting looks together…</p>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="look-results-panel">
        <p className="style-request-error">{error}</p>
      </div>
    );
  }

  if (!result) return null;

  return (
    <div className="look-results-panel">
      <div className="look-results-header">
        <h3 className="h6 mb-1">Recommended Looks</h3>
        <p className="look-results-meta">
          {result.critique.iterations} loop iteration{result.critique.iterations === 1 ? "" : "s"} · verdict:{" "}
          <strong>{result.critique.verdict}</strong>
        </p>
        {result.critique.summary && <p className="look-results-summary">{result.critique.summary}</p>}
      </div>

      <div className="look-results-grid">
        {result.looks.map((look, index) => {
          const products = productsFor(look);
          const total = products.reduce((sum, p) => sum + p.price, 0);
          return (
            <div className="look-card" key={index}>
              <h4 className="h6">{look.name || look.title}</h4>
              <ul className="look-card-items">
                {products.map((product) => (
                  <li key={product.id}>
                    {product.name} — ${product.price}
                  </li>
                ))}
              </ul>
              <p className="look-card-total">Total: ${total}</p>
              <p className="look-card-reasoning">{look.reasoning}</p>
              {look.stylistNote && <p className="look-card-note">{look.stylistNote}</p>}
              <LookActions
                key={`${result.id || ""}-${index}`}
                look={look}
                products={products}
                onSaveLook={onSaveLook}
                boards={boards}
                onBoardsChange={onBoardsChange}
                onTryLook={onTryLook}
              />
              {shop && (
                <ShopTheLook
                  key={`${result.id || ""}-${index}`}
                  look={look}
                  styleRequest={shop.styleRequest}
                  idToken={shop.idToken}
                  savedIds={shop.savedIds}
                  onToggleSave={shop.onToggleSave}
                  autoRun
                  startDelayMs={index * 1500}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
