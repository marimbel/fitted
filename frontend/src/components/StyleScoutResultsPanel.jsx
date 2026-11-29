/**
 * StyleScoutResultsPanel.jsx
 *
 * Shows the result of the StyleScout agent (POST /api/style-search,
 * agents/styleScout.js): a deterministic visual-similarity ranking step
 * (candidates, each with a `similarity` score) curated and explained by
 * one Gemini call (`curation.curated`, each item naming a `reason`).
 *
 * This is deliberately a SEPARATE component from LookResultsPanel.jsx
 * rather than a shared one -- the two agents return genuinely different
 * shapes (StyleScout: candidates + a curation list of {productId,
 * reason}; the Orchestrator: full "looks" with a rule-check/critique
 * trace) because they ARE different agents solving different problems
 * ("what looks like this photo" vs. "build me a complete outfit"), and
 * forcing one shared shape between them would hide that difference
 * rather than show it.
 *
 * Props:
 *   status     - "idle" | "loading" | "done" | "error"
 *   result     - { candidates, curation: { curated, summary } } | null
 *   error      - error message string, or null
 *   archetype  - the chosen style archetype object (for the heading),
 *                or null
 *   selectedProductIds / favoriteIds / onSelectProduct / onToggleFavorite
 *              - passed straight through to ProductCard so a StyleScout
 *                match can be queued for try-on or favorited exactly
 *                like any other product card in the app
 */
import ProductCard from "./ProductCard.jsx";

export default function StyleScoutResultsPanel({
  status,
  result,
  error,
  archetype,
  selectedProductIds,
  favoriteIds,
  onSelectProduct,
  onToggleFavorite,
}) {
  if (status === "idle") return null;

  if (status === "loading") {
    return (
      <div className="style-scout-results">
        <div className="try-on-loading">
          <span className="try-on-spinner" aria-hidden="true"></span>
          <p>StyleScout is comparing the catalog against {archetype?.title || "this style"}…</p>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="style-scout-results">
        <p className="style-request-error">{error}</p>
      </div>
    );
  }

  if (!result) return null;

  // curation.curated only has {productId, reason} -- look the full
  // product object up in `candidates` (which StyleScout's own
  // deterministic ranking step already attached a `similarity` score
  // to) rather than the whole catalog, since curated is always a
  // subset of candidates.
  const curatedProducts = result.curation.curated
    .map((item) => {
      const product = result.candidates.find((candidate) => candidate.id === item.productId);
      return product ? { ...product, reason: item.reason } : null;
    })
    .filter(Boolean);

  return (
    <div className="style-scout-results">
      <div className="look-results-header">
        <h3 className="h6 mb-1">StyleScout matches{archetype ? ` for ${archetype.title}` : ""}</h3>
        {result.curation.summary && <p className="look-results-summary">{result.curation.summary}</p>}
      </div>

      <div className="row g-3 g-lg-4">
        {curatedProducts.map((product) => (
          <div className="col-6 col-lg-4 col-xl-3" key={product.id}>
            <ProductCard
              product={product}
              isSelected={selectedProductIds.includes(product.id)}
              isFavorite={favoriteIds.includes(product.id)}
              onSelect={() => onSelectProduct(product)}
              onToggleFavorite={() => onToggleFavorite(product)}
            />
            <p className="style-scout-reason">{product.reason}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
