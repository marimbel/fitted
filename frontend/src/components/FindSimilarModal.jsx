import { useEffect, useState } from "react";
import { trackEvent } from "../services/analytics.js";
import Modal from "./Modal.jsx";
import { requestFindSimilar } from "../services/findSimilarService.js";

/**
 * FindSimilarModal.jsx -- "Find Similar Styles"
 *
 * Shows the items the user hearted (My Closet), lets them pick up to
 * MAX_PICK, and asks the Find Similar Styles agent for real products like
 * them online. While it works, the four agent steps are shown; afterwards
 * the agent's actual trace is available under "How these were found".
 *
 * Props:
 *   isOpen, onClose
 *   likedItems  - saved products/photos ({ id, name, category, image })
 *   auth        - useGoogleAuth() result (needs isSignedIn + idToken)
 *   savedIds    - favoriteIds, to show which found products are saved
 *   onToggleSave(product) - save/unsave a found product in My Closet
 */
const MAX_PICK = 4;
const STEPS = [
  { agent: "StyleReader", text: "Reading your liked pieces" },
  { agent: "SearchPlanner", text: "Planning shopping searches" },
  { agent: "ShoppingSearch", text: "Searching online stores" },
  { agent: "Ranker", text: "Picking the closest matches" },
];

export default function FindSimilarModal({ isOpen, onClose, likedItems, auth, savedIds, onToggleSave }) {
  const [picked, setPicked] = useState([]);
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [stepIndex, setStepIndex] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Default selection: the most recently saved pieces.
  useEffect(() => {
    if (isOpen && status === "idle") setPicked(likedItems.slice(-MAX_PICK).map((item) => item.id));
  }, [isOpen, likedItems, status]);

  // Advance the step list while the request runs (the real trace replaces it after).
  useEffect(() => {
    if (status !== "loading") return undefined;
    setStepIndex(0);
    const timer = setInterval(() => setStepIndex((i) => Math.min(i + 1, STEPS.length - 1)), 4500);
    return () => clearInterval(timer);
  }, [status]);

  function togglePick(id) {
    setPicked((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : current.length < MAX_PICK ? [...current, id] : current
    );
  }

  async function handleFind() {
    setStatus("loading");
    setError(null);
    try {
      const chosen = likedItems.filter((item) => picked.includes(item.id));
      setResult(await requestFindSimilar({ idToken: auth.idToken, likedItems: chosen }));
      setStatus("done");
      trackEvent({ category: "Find Similar", action: "Ran Find Similar", label: `${chosen.length} item(s)` });
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  function reset() {
    setStatus("idle");
    setResult(null);
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Find Similar Styles" size="lg">
      <span className="eyebrow">Find Similar Styles</span>
      <h2 className="find-similar-title">Pieces like the ones you love</h2>

      {!auth.isSignedIn ? (
        <p className="find-similar-note">Sign in to search online stores for pieces like your saved ones.</p>
      ) : likedItems.length === 0 ? (
        <p className="find-similar-note">
          Your closet is empty. Tap the &#9825; on pieces you like on the{" "}
          <a href="/inspiration.html">Inspiration</a> page, then come back here.
        </p>
      ) : status === "idle" || status === "error" ? (
        <>
          <p className="find-similar-note">
            Choose up to {MAX_PICK} saved pieces. The agent studies each photo, searches online stores and keeps only the
            closest matches.
          </p>
          <div className="find-similar-picks">
            {likedItems.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`find-similar-pick${picked.includes(item.id) ? " is-picked" : ""}`}
                onClick={() => togglePick(item.id)}
                aria-pressed={picked.includes(item.id)}
              >
                <img src={item.image} alt="" />
                <span>{item.category || item.name}</span>
              </button>
            ))}
          </div>
          {error && <p className="find-similar-error">{error}</p>}
          <button type="button" className="btn-fitted btn-dark" disabled={picked.length === 0} onClick={handleFind}>
            Find similar ({picked.length})
          </button>
        </>
      ) : status === "loading" ? (
        <ol className="find-similar-steps" aria-live="polite">
          {STEPS.map((s, i) => (
            <li key={s.agent} className={i < stepIndex ? "is-done" : i === stepIndex ? "is-active" : ""}>
              <strong>{s.agent}</strong> {s.text}
              {i === stepIndex ? "…" : ""}
            </li>
          ))}
        </ol>
      ) : (
        <>
          {result.summary && <p className="find-similar-summary">{result.summary}</p>}
          {result.groups.map((group) => (
            <section key={group.likedItem.id} className="find-similar-group">
              <div className="find-similar-group-head">
                <img src={group.likedItem.image} alt="" />
                <div>
                  <span className="eyebrow">Because you saved</span>
                  <h3>{group.description || group.likedItem.name}</h3>
                </div>
              </div>
              {group.matches.length === 0 ? (
                <p className="find-similar-note">No close matches found online for this one.</p>
              ) : (
                <div className="find-similar-results">
                  {group.matches.map((product) => {
                    const saved = savedIds.includes(`web-${product.id}`);
                    return (
                      <article key={product.id} className="find-similar-card">
                        <div className="find-similar-card-img">
                          <img src={product.image} alt={product.title} loading="lazy" />
                          <button
                            type="button"
                            className={`insp-heart${saved ? " is-active" : ""}`}
                            aria-pressed={saved}
                            aria-label={saved ? "Remove from My Closet" : "Add to My Closet"}
                            onClick={() =>
                              onToggleSave({
                                id: `web-${product.id}`,
                                name: product.title,
                                category: group.likedItem.category || "Found online",
                                price: product.priceValue ?? 0,
                                image: product.image,
                                link: product.link,
                              })
                            }
                          >
                            {saved ? "♥" : "♡"}
                          </button>
                        </div>
                        <p className="find-similar-card-title">{product.title}</p>
                        <p className="find-similar-card-meta">
                          {product.price} · {product.store}
                        </p>
                        <p className="find-similar-card-reason">{product.reason}</p>
                        <a
                          href={product.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => trackEvent({ category: "Find Similar", action: "Opened Store Link", label: product.store })}
                        >
                          View at store &rarr;
                        </a>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
          <details className="find-similar-trace">
            <summary>How these were found ({result.searchesUsed} searches)</summary>
            <ol>
              {result.trace.map((t) => (
                <li key={t.agent}>
                  <strong>{t.agent}</strong> — {t.action} <em>({(t.ms / 1000).toFixed(1)}s)</em>
                  <ul>
                    {[].concat(t.detail).map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </details>
          <button type="button" className="btn-fitted btn-outline" onClick={reset}>
            Search again
          </button>
        </>
      )}
    </Modal>
  );
}
