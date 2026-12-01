import { useEffect, useState } from "react";
import ProductCard from "./ProductCard.jsx";
import { readCachedPicks, requestShopPicks } from "../services/shopPicksService.js";
import { trackEvent } from "../services/analytics.js";

/**
 * ShopPicks.jsx
 *
 * "Picked for you" at the top of the Shop: the ShopCurator agent's
 * ranking of the Shop catalog for this shopper, from what's in My Closet,
 * their LookBuilder answers and their past style requests. Each pick
 * shows the agent's one-line reason.
 *
 * Runs automatically for signed-in users (once per closet per browser
 * session, see shopPicksService.js); "Refresh picks" asks again.
 *
 * Props:
 *   auth          - the shared Google sign-in
 *   closetItems   - everything in My Closet (App.jsx's likedItems)
 *   selectedProductIds, onSelectProduct, favoriteIds, onToggleFavorite
 *                 - the same card handlers the Shop grid uses
 */
export default function ShopPicks({ auth, closetItems, selectedProductIds, onSelectProduct, favoriteIds, onToggleFavorite }) {
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const closetKey = closetItems.map((item) => item.id).sort().join("|");

  async function loadPicks({ force = false } = {}) {
    const cached = !force && readCachedPicks(closetItems);
    if (cached) {
      setResult(cached);
      setStatus("done");
      return;
    }
    setStatus("loading");
    setError(null);
    try {
      const picks = await requestShopPicks({ idToken: auth.idToken, closetItems });
      setResult(picks);
      setStatus("done");
      trackEvent({ category: "API Request", action: "Called Gemini API", label: "ShopCurator" });
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  // Re-run when the user signs in or their closet changes.
  useEffect(() => {
    if (auth.isSignedIn && auth.idToken) loadPicks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.isSignedIn, auth.idToken, closetKey]);

  if (!auth.isSignedIn) {
    return (
      <section className="shop-picks shop-picks-signed-out">
        <h2 className="h5">Picked for you</h2>
        <p className="style-request-status">Sign in (Fitting Room → Get AI Style Recommendations) and heart a few pieces: ShopCurator will pick Shop items that suit you.</p>
      </section>
    );
  }

  const picks = result?.picks || [];
  const signals = result?.signals;

  return (
    <section className="shop-picks" aria-labelledby="shop-picks-title">
      <div className="shop-picks-head">
        <div>
          <h2 id="shop-picks-title" className="h5">Picked for you</h2>
          {signals && (
            <p className="shop-picks-signals">
              ShopCurator used {signals.closetCount} closet piece{signals.closetCount === 1 ? "" : "s"}
              {signals.hasLookBuilder ? ", your LookBuilder answers" : ""}
              {signals.requestCount ? `, and ${signals.requestCount} past request${signals.requestCount === 1 ? "" : "s"}` : ""}.
            </p>
          )}
        </div>
        <button type="button" className="btn-fitted btn-outline btn-sm" onClick={() => loadPicks({ force: true })} disabled={status === "loading"}>
          Refresh picks
        </button>
      </div>

      {status === "loading" && (
        <div className="try-on-loading">
          <span className="try-on-spinner" aria-hidden="true"></span>
          <p>ShopCurator is reading your closet and past requests…</p>
        </div>
      )}
      {status === "error" && <p className="style-request-error">{error}</p>}
      {status === "done" && result?.summary && <p className="shop-picks-summary">{result.summary}</p>}
      {status === "done" && picks.length === 0 && (
        <p className="style-request-status">Nothing to personalize from yet. Heart a few pieces or try LookBuilder, then press Refresh picks.</p>
      )}

      {status === "done" && picks.length > 0 && (
        <div className="row g-3 g-lg-4">
          {picks.map(({ product, reason }) => (
            <div className="col-6 col-lg-4 col-xl-3" key={product.id}>
              <ProductCard
                product={product}
                isSelected={selectedProductIds.includes(product.id)}
                isFavorite={favoriteIds.includes(product.id)}
                onSelect={() => onSelectProduct(product)}
                onToggleFavorite={() => onToggleFavorite(product)}
              />
              <p className="shop-picks-reason">{reason}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
