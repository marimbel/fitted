import { trackEvent } from "../services/analytics.js";
import { toProduct } from "../services/webShopService.js";

/**
 * WebProductCard.jsx
 *
 * One real product from Google Shopping (found by the ShopScout agent):
 * photo, store, title, price, the agent's reason (when it has one) and a
 * link to buy it. The heart saves it to My Closet and "Try It On" puts it
 * in the Fitting Room's try-on queue -- both receive the product in the
 * app's usual shape (webShopService.js's toProduct()).
 *
 * WebProductRow lays a list of them out as a responsive grid.
 *
 * Props:
 *   result      - { id, title, price, store, link, image, reason? }
 *   source      - label kept on the saved item ("Shop search", ...)
 *   isSaved, isSelected
 *   onToggleSave(product), onTryOn(product) - optional
 */
export default function WebProductCard({ result, source, isSaved, isSelected, onToggleSave, onTryOn }) {
  const product = toProduct(result, source);
  return (
    <article className={`web-card${isSelected ? " is-selected" : ""}`}>
      <div className="web-card-img">
        <img src={result.image} alt={result.title} loading="lazy" />
        {onToggleSave && (
          <button
            type="button"
            className={`web-card-heart${isSaved ? " is-active" : ""}`}
            aria-pressed={isSaved}
            aria-label={isSaved ? "Remove from My Closet" : "Save to My Closet"}
            onClick={() => onToggleSave(product)}
          >
            {isSaved ? "♥" : "♡"}
          </button>
        )}
      </div>
      <div className="web-card-body">
        <p className="web-card-store">{result.store}</p>
        <p className="web-card-title">{result.title}</p>
        {result.reason && <p className="web-card-reason">{result.reason}</p>}
        <p className="web-card-price">{result.price}</p>
        <div className="web-card-actions">
          {onTryOn && (
            <button type="button" className="btn-fitted btn-outline btn-sm" onClick={() => onTryOn(product)}>
              {isSelected ? "✓ Trying On" : "Try It On"}
            </button>
          )}
          <a
            className="web-card-link"
            href={result.link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackEvent({ category: "Shop", action: "Opened Store Link", label: result.store })}
          >
            View at store ↗
          </a>
        </div>
      </div>
    </article>
  );
}

export function WebProductRow({ results, source, savedIds = [], selectedIds = [], onToggleSave, onTryOn }) {
  return (
    <div className="web-card-grid">
      {results.map((result) => (
        <WebProductCard
          key={result.id}
          result={result}
          source={source}
          isSaved={savedIds.includes(`web-${result.id}`)}
          isSelected={selectedIds.includes(`web-${result.id}`)}
          onToggleSave={onToggleSave}
          onTryOn={onTryOn}
        />
      ))}
    </div>
  );
}
