import { useEffect, useState } from "react";
import { discoverItems, readCachedDiscover } from "../services/webShopService.js";
import { trackEvent } from "../services/analytics.js";
import { WebProductRow } from "./WebProductCard.jsx";

/**
 * ShopDiscover.jsx
 *
 * "Suggested for you": real products picked for this shopper by the
 * ShopScout agent (POST /api/shop/discover). The agent writes searches
 * from My Closet, LookBuilder answers and past style requests, then runs
 * two of them at random -- "Shuffle" asks for a fresh random pair.
 *
 * Runs once per browser session (cached in sessionStorage), signed in only.
 *
 * Props: auth, closetItems, savedIds, selectedIds, onToggleSave, onTryOn
 */
export default function ShopDiscover({ auth, closetItems, savedIds, selectedIds, onToggleSave, onTryOn }) {
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  async function load({ force = false } = {}) {
    const cached = !force && readCachedDiscover();
    if (cached) {
      setResult(cached);
      setStatus("done");
      return;
    }
    setStatus("loading");
    setError(null);
    try {
      const found = await discoverItems({ idToken: auth.idToken, closetItems });
      setResult(found);
      setStatus("done");
      trackEvent({ category: "API Request", action: "Called Gemini API", label: "ShopScout" });
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  useEffect(() => {
    if (auth?.isSignedIn && auth.idToken) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.isSignedIn, auth?.idToken]);

  return (
    <section className="shop-panel">
      <div className="shop-panel-head">
        <div>
          <p className="eyebrow">From real stores · ShopScout agent</p>
          <h2 className="shop-panel-title">Suggested for you</h2>
        </div>
        {auth?.isSignedIn && (
          <button type="button" className="btn-fitted btn-outline btn-sm btn-rounded" onClick={() => load({ force: true })} disabled={status === "loading"}>
            ↻ Shuffle
          </button>
        )}
      </div>

      {!auth?.isSignedIn && (
        <p className="shop-panel-note">
          Sign in on the Fitting Room page and heart a few pieces. ShopScout will then search real stores for things that suit you.
        </p>
      )}
      {status === "loading" && (
        <p className="style-request-status">
          <span className="try-on-spinner" aria-hidden="true"></span> ShopScout is planning searches from your closet and searching Google Shopping…
        </p>
      )}
      {status === "error" && <p className="style-request-error">{error}</p>}
      {status === "done" && (
        <>
          <p className="shop-panel-note">
            {result.personalized ? "Based on your closet and past requests. " : "Heart a few pieces to personalize these. "}
            Searched: {result.searches.map((s) => `“${s.query}”`).join(" and ")}.
          </p>
          {result.results.length === 0 ? (
            <p className="style-request-status">Nothing came back this time. Press Shuffle to try other searches.</p>
          ) : (
            <WebProductRow
              results={result.results}
              source="Suggested for you"
              savedIds={savedIds}
              selectedIds={selectedIds}
              onToggleSave={onToggleSave}
              onTryOn={onTryOn}
            />
          )}
        </>
      )}
    </section>
  );
}
