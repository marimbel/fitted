import { useState } from "react";
import { searchStores } from "../services/webShopService.js";
import { trackEvent } from "../services/analytics.js";
import { WebProductRow } from "./WebProductCard.jsx";

/**
 * ShopSearch.jsx
 *
 * "Search for items" at the top of the Shop: the shopper types what they
 * want and ShopScout runs a real Google Shopping search
 * (POST /api/shop/search). Works signed in or not.
 *
 * Local state: the text in the box, the request status, and the result.
 *
 * Props: auth, savedIds, selectedIds, onToggleSave, onTryOn
 */
const EXAMPLES = ["disco dress", "linen wide leg pants", "camel wool coat", "white sneakers"];

export default function ShopSearch({ auth, savedIds, selectedIds, onToggleSave, onTryOn }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  async function runSearch(query) {
    const trimmed = query.trim();
    if (!trimmed) return;
    setText(trimmed);
    setStatus("loading");
    setError(null);
    try {
      const found = await searchStores({ idToken: auth?.isSignedIn ? auth.idToken : null, query: trimmed });
      setResult(found);
      setStatus("done");
      trackEvent({ category: "API Request", action: "Searched Real Stores", label: trimmed });
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  return (
    <section className="shop-panel">
      <div className="shop-panel-head">
        <div>
          <p className="eyebrow">Search real stores</p>
          <h2 className="shop-panel-title">Search for items</h2>
        </div>
      </div>
      <form
        className="shop-search-form"
        onSubmit={(event) => {
          event.preventDefault();
          runSearch(text);
        }}
      >
        <input
          type="search"
          className="shop-search-input"
          placeholder="What are you looking for? e.g. a disco dress"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label="Search real stores"
        />
        <button type="submit" className="btn-fitted btn-dark btn-rounded" disabled={!text.trim() || status === "loading"}>
          {status === "loading" ? "Searching…" : "Search"}
        </button>
      </form>
      <div className="shop-search-examples">
        <span>Try:</span>
        {EXAMPLES.map((example) => (
          <button key={example} type="button" className="shop-chip" onClick={() => runSearch(example)}>
            {example}
          </button>
        ))}
      </div>

      {status === "loading" && (
        <p className="style-request-status">
          <span className="try-on-spinner" aria-hidden="true"></span> Searching Google Shopping…
        </p>
      )}
      {status === "error" && <p className="style-request-error">{error}</p>}
      {status === "done" && result.results.length === 0 && (
        <p className="style-request-status">No products found for "{result.query}". Try fewer or different words.</p>
      )}
      {status === "done" && result.results.length > 0 && (
        <>
          <p className="shop-panel-note">
            {result.results.length} real products for “{result.query}” from Google Shopping
          </p>
          <WebProductRow
            results={result.results}
            source="Shop search"
            savedIds={savedIds}
            selectedIds={selectedIds}
            onToggleSave={onToggleSave}
            onTryOn={onTryOn}
          />
        </>
      )}
    </section>
  );
}
