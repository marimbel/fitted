import { useEffect, useRef, useState } from "react";
import { requestShopTheLook } from "../services/shopTheLookService.js";
import { trackEvent } from "../services/analytics.js";

/**
 * ShopTheLook.jsx
 *
 * The "Shop this look" button under each recommended look, and the real
 * products it finds. Clicking it asks the Shop the Look agent (backend
 * agents/shopTheLook.js) to search Google Shopping for every piece of the
 * look, then shows the closest real products with their price, store and
 * a link -- the look's catalog pieces turned into things you can buy.
 *
 * Its own small state machine, like the other agent panels:
 *   status: "idle" -> "loading" -> "done" | "error"
 *
 * Props:
 *   look          - { name, productIds }
 *   styleRequest  - the request the looks were built from (budget, colours...)
 *   idToken       - signed-in user's token
 *   savedIds      - ids already in My Closet (to fill the hearts)
 *   onToggleSave  - (item) => void, add/remove a product in My Closet
 *   autoRun       - start searching as soon as the look appears (no click
 *                   needed), so every generated look shows real products
 *   startDelayMs  - wait this long before an autoRun, so three looks don't
 *                   all hit Google Shopping and Gemini at the same instant
 */
export default function ShopTheLook({ look, styleRequest, idToken, savedIds = [], onToggleSave, autoRun = false, startDelayMs = 0 }) {
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Click handler: run the agent once; the results stay until the looks change.
  async function handleShop() {
    setStatus("loading");
    setError(null);
    try {
      const data = await requestShopTheLook({ idToken, look, styleRequest });
      setResult(data);
      setStatus("done");
      trackEvent({ category: "Shop the Look", action: autoRun ? "Auto-ran Shop the Look" : "Ran Shop the Look", label: look.name || look.title });
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  // autoRun: search once when this look first appears. The ref makes sure
  // it fires only once per look (React may run effects twice in dev).
  const hasAutoRun = useRef(false);
  useEffect(() => {
    if (!autoRun || !idToken || hasAutoRun.current) return undefined;
    const timerId = setTimeout(() => {
      if (hasAutoRun.current) return;
      hasAutoRun.current = true; // set when it actually starts, so a cancelled timer can be re-armed
      handleShop();
    }, startDelayMs);
    return () => clearTimeout(timerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, idToken]);

  if (!idToken) return null;

  if (status === "idle" || status === "error") {
    return (
      <div className="shop-look">
        <button type="button" className="btn-fitted btn-dark btn-sm" onClick={handleShop}>
          {status === "error" ? "Try the real-product search again" : autoRun ? "Finding real products…" : "Shop this look"}
        </button>
        {status === "error" && <p className="style-request-error">{error}</p>}
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div className="shop-look">
        <p className="style-request-status">
          <span className="try-on-spinner" aria-hidden="true"></span> Searching Google Shopping for each piece…
        </p>
      </div>
    );
  }

  return (
    <div className="shop-look">
      <p className="shop-look-heading">
        Real products{result.cheapestTotal ? ` · from $${result.cheapestTotal} for the whole look` : ""}
      </p>
      {result.pieces.map((entry) => (
        <div key={entry.piece.id} className="shop-look-piece">
          <p className="shop-look-piece-name">
            Instead of {entry.piece.name}
            {entry.budgetCap ? <span className="shop-look-cap"> · up to ${entry.budgetCap}</span> : null}
            {entry.overBudget ? <span className="shop-look-cap"> · nothing under budget, cheapest shown</span> : null}
          </p>
          {entry.matches.length === 0 ? (
            <p className="style-request-status">No close match found online.</p>
          ) : (
            <div className="shop-look-row">
              {entry.matches.map((product) => {
                const closetId = `web-${product.id}`;
                const saved = savedIds.includes(closetId);
                return (
                  <article key={product.id} className="find-similar-card shop-look-card">
                    <div className="find-similar-card-img">
                      <img src={product.image} alt={product.title} loading="lazy" />
                      {onToggleSave && (
                        <button
                          type="button"
                          className={`insp-heart${saved ? " is-active" : ""}`}
                          aria-pressed={saved}
                          aria-label={saved ? "Remove from My Closet" : "Add to My Closet"}
                          onClick={() =>
                            onToggleSave({
                              id: closetId,
                              name: product.title,
                              category: entry.piece.category,
                              price: product.priceValue ?? 0,
                              image: product.image,
                              link: product.link,
                              source: "Shop the Look",
                            })
                          }
                        >
                          {saved ? "♥" : "♡"}
                        </button>
                      )}
                    </div>
                    <p className="find-similar-card-title">{product.title}</p>
                    <p className="find-similar-card-meta">
                      <strong>{product.price}</strong> · {product.store}
                    </p>
                    <p className="find-similar-card-reason">{product.reason}</p>
                    <a
                      href={product.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEvent({ category: "Shop the Look", action: "Opened Store Link", label: product.store })}
                    >
                      View at store &rarr;
                    </a>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
