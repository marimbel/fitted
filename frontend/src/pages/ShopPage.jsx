import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import CategoryFilter from "../components/CategoryFilter.jsx";
import ProductGrid from "../components/ProductGrid.jsx";
import ShopPicks from "../components/ShopPicks.jsx";
import ShopSearch from "../components/ShopSearch.jsx";
import ShopDiscover from "../components/ShopDiscover.jsx";

/**
 * ShopPage.jsx
 *
 * A dedicated full-catalog browsing view, reusing the exact same
 * CategoryFilter and ProductGrid components as the Fitting Room page.
 * Selecting a product here updates the same lifted `selectedProduct`
 * state in App.jsx, so the choice is already waiting in the Fitting
 * Room when the user heads over there to try it on.
 *
 * PROJECT 2: unlike the Fitting Room's catalog (data/products.js,
 * curated and validated by the agent pipeline), this page's products
 * come from a REAL external commerce API -- Shopify's Mock Shop (see
 * backend/services/mockShopService.js) -- fetched once in App.jsx and
 * passed down as props, rather than imported as static data. That's
 * why this component takes `products`/`status`/`error` instead of
 * reaching for a local data file: it's purely presentational, the same
 * "dumb component" pattern ProductCard already uses.
 *
 * The page has four parts, top to bottom:
 *   1. "Search for items" (ShopSearch.jsx) -- a real Google Shopping
 *      search through the ShopScout agent.
 *   2. "Suggested for you" (ShopDiscover.jsx) -- ShopScout writes searches
 *      from the shopper's closet and past requests, runs two at random.
 *   3. "Picked for you" (ShopPicks.jsx) -- the ShopCurator agent ranks the
 *      Mock Shop catalog for this shopper.
 *   4. "All products" -- the Mock Shop catalog with category filters.
 */
export default function ShopPage({ products, status, error, selectedProduct, selectedProductIds, onSelectProduct, favoriteIds, onToggleFavorite, auth, closetItems = [], onToggleExternalItem }) {
  const [activeCategory, setActiveCategory] = useState("All");

  // Mock Shop's own catalog doesn't share Fitted's fashion categories
  // (Tops/Outerwear/Dresses/Bottoms), so the filter list is built from
  // whatever categories the live API actually returned, instead of a
  // fixed list -- see mockShopService.js's normalizeMockShopProduct().
  const categories = useMemo(() => {
    const unique = [...new Set(products.map((product) => product.category))].sort();
    return ["All", ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (activeCategory === "All") return products;
    return products.filter((product) => product.category === activeCategory);
  }, [products, activeCategory]);

  return (
    <div>
      <div className="fitting-room-heading">
        <h1>Shop</h1>
        <p>Real products from Google Shopping, picked for you by Fitted's agents, plus the live Shopify Mock Shop catalog.</p>
      </div>

      {/* Real-store products: heart saves to My Closet, Try It On adds to the queue. */}
      <ShopSearch
        auth={auth}
        savedIds={favoriteIds}
        selectedIds={selectedProductIds || []}
        onToggleSave={onToggleExternalItem}
        onTryOn={onSelectProduct}
      />
      <ShopDiscover
        auth={auth}
        closetItems={closetItems}
        savedIds={favoriteIds}
        selectedIds={selectedProductIds || []}
        onToggleSave={onToggleExternalItem}
        onTryOn={onSelectProduct}
      />

      {selectedProduct && (
        <div className="shop-selection-note">
          <strong>{selectedProduct.name}</strong> is selected —{" "}
          <Link to="/">head to the Fitting Room to try it on</Link>.
        </div>
      )}

      {status === "loading" && <p className="shop-status">Loading the live catalog…</p>}

      {status === "error" && (
        <p className="shop-status shop-status-error">Couldn't reach Mock Shop right now ({error}). Try refreshing in a moment.</p>
      )}

      {status === "done" && auth && (
        <ShopPicks
          auth={auth}
          closetItems={closetItems}
          selectedProductIds={selectedProductIds || []}
          onSelectProduct={onSelectProduct}
          favoriteIds={favoriteIds}
          onToggleFavorite={onToggleFavorite}
        />
      )}

      {status === "done" && (
        <>
          <h2 className="h5 shop-all-heading">All products <span className="shop-all-source">· Shopify Mock Shop catalog</span></h2>
          <CategoryFilter categories={categories} activeCategory={activeCategory} onChange={setActiveCategory} />

          <ProductGrid
            products={filteredProducts}
            selectedProductIds={selectedProductIds || (selectedProduct ? [selectedProduct.id] : [])}
            favoriteIds={favoriteIds}
            onSelectProduct={onSelectProduct}
            onToggleFavorite={onToggleFavorite}
            emptyMessageTitle="No products in this category yet."
            emptyMessageBody="Try selecting a different filter above."
          />
        </>
      )}
    </div>
  );
}
