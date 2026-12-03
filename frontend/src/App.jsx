import { useState, useEffect, useRef } from "react";
import { HashRouter, Routes, Route, useLocation } from "react-router-dom";
import { readClosetIds, writeClosetIds, readInspirationItems, saveExternalItem, readItemsMap, writeItemsMap, readRemovedIds, clearRemovedIds, readBoards, writeBoards, takePendingTryOn } from "./services/closetStorage.js";
import { fetchServerCloset, saveServerCloset, mergeClosets } from "./services/closetSync.js";
import { PRODUCTS } from "./data/products.js";
import Navbar from "./components/Navbar.jsx";
import SpaTabs from "./components/SpaTabs.jsx";
import FittingRoomPage from "./pages/FittingRoomPage.jsx";
import ShopPage from "./pages/ShopPage.jsx";
import MyLooksPage from "./pages/MyLooksPage.jsx";
import SiteFooter from "./components/SiteFooter.jsx";
import AgentActivityToasts from "./components/AgentActivityToasts.jsx";
import GooglePhotosPage from "./pages/GooglePhotosPage.jsx";
import SavedLooksPage from "./pages/SavedLooksPage.jsx";
import { useGoogleAuth } from "./hooks/useGoogleAuth.js";
import { trackPageview, trackEvent } from "./services/analytics.js";
import { apiFetch } from "./services/apiClient.js";

// HashRouter navigation (e.g. #/shop) never triggers a real browser page
// load, so GA4 can't see those "page" changes on its own -- this small
// component sends one manually every time the SPA's route changes.
// useLocation() only works inside a Router, which is why this is its
// own component rendered under <HashRouter> below, rather than logic
// inside App() itself.
function RouteTracker() {
  const location = useLocation();
  useEffect(() => {
    trackPageview(`/app.html#${location.pathname}`);
  }, [location.pathname]);
  return null;
}

/**
 * App.jsx
 *
 * The root component of the Virtual Fitting Room SPA. This is where all
 * of the shared state lives ("lifted state"): the uploaded photo, the
 * selected product, the list of favorited product ids, and — for
 * Project 2 — the signed-in Google user. Lifting this up to the common
 * ancestor of every page that needs it is the standard React pattern
 * for sharing data between sibling components: Fitting Room needs auth
 * to call the backend, and My Looks needs the SAME auth (not a second,
 * independent sign-in) to read back what was saved under that account.
 *
 * We use HashRouter instead of BrowserRouter so that client-side routes
 * like #/shop work correctly when the site is served as static files
 * from Apache (see DockerContainer/) without any server-side rewrite
 * rules — a real requirement once this gets deployed to EC2.
 */
export default function App() {
  // useState returns [currentValue, setterFunction]. Every time a setter
  // is called, React re-renders this component (and its children) with
  // the new value.
  const [photo, setPhoto] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  // My Closet: saved product ids. Starts from (and is saved back to)
  // localStorage -- see services/closetStorage.js -- so it survives
  // reloads and includes items saved on the Inspiration page. Passing a
  // FUNCTION to useState makes React read storage only on first render.
  const [favoriteIds, setFavoriteIds] = useState(() => readClosetIds());
  const [inspirationItems, setInspirationItems] = useState(() => readInspirationItems());

  // Whenever favoriteIds changes, write it back to localStorage.
  useEffect(() => {
    writeClosetIds(favoriteIds);
  }, [favoriteIds]);

  // The Fitting Room's try-on QUEUE -- unlike `selectedProduct` above
  // (a single pointer shared with Shop/My Looks for cross-page
  // continuity), this can hold more than one product at once, so the
  // user can layer several items onto the same photo in one "Try It
  // On" (see FittingRoomPage.handleTryOn, which chains one real
  // Virtual Try-On call per queued item). Lifted here rather than kept
  // local to FittingRoomPage for the same reason `photo` is: it's part
  // of this page's shared, persisted-across-navigation state.
  const [selectedProducts, setSelectedProducts] = useState([]);

  function handleToggleSelectedProduct(product) {
    setSelectedProducts((current) => {
      const alreadyQueued = current.some((item) => item.id === product.id);
      return alreadyQueued
        ? current.filter((item) => item.id !== product.id) // already queued -> remove
        : [...current, product]; // not queued yet -> add
    });
    // Keep the single cross-page pointer in sync too, so Shop/My Looks
    // still reflect "the last thing picked in the Fitting Room" the
    // same way they already reflect picks made on each other.
    setSelectedProduct(product);
  }

  function handleRemoveSelectedProduct(product) {
    setSelectedProducts((current) => current.filter((item) => item.id !== product.id));
  }

  // "Try this look" (Fitting Room closet): replace the queue with every
  // piece of a saved look at once.
  function handleSetSelectedProducts(products) {
    setSelectedProducts(products);
    if (products.length) setSelectedProduct(products[products.length - 1]);
  }

  // Items sent from the Inspiration page's "Try it on" button (it can't
  // reach React state, so it leaves them in localStorage -- see
  // closetStorage.takePendingTryOn). Read once, on first load.
  useEffect(() => {
    const pending = takePendingTryOn();
    if (pending.length === 0) return;
    setInspirationItems(readInspirationItems());
    setSelectedProducts((current) => [...current, ...pending.filter((item) => !current.some((c) => c.id === item.id))]);
    setSelectedProduct(pending[pending.length - 1]);
  }, []);

  // Google Photos imports (each one Gemini-analyzed) -- lifted here,
  // not local to either page that touches it, so the dedicated Google
  // Photos tab (GooglePhotosPage.jsx) and the Fitting Room's "Generate
  // Looks" flow (FittingRoomPage.jsx) both see the same list, the same
  // way `photo` and `shopProducts` are shared across pages below.
  const [photoAnalyses, setPhotoAnalyses] = useState([]);

  function handleAnalysesAdded(newAnalyses) {
    setPhotoAnalyses((current) => [...current, ...newAnalyses]);
  }

  // Project 2: the Shop page's catalog, fetched once here (not inside
  // ShopPage itself) from a REAL external commerce API -- Shopify's
  // Mock Shop (see backend/services/mockShopService.js) -- and lifted
  // up for the same reason `auth` is: My Looks needs to resolve a
  // favorited Mock Shop product by id too, so it can't only know about
  // the local data/products.js catalog the Fitting Room still uses.
  const [shopProducts, setShopProducts] = useState([]);
  const [shopStatus, setShopStatus] = useState("loading"); // loading | done | error
  const [shopError, setShopError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/api/shop/products")
      .then(({ products }) => {
        if (!cancelled) {
          // Guard: a bad or empty response must never crash the whole app.
          setShopProducts(Array.isArray(products) ? products : []);
          setShopStatus("done");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setShopError(err.message);
          setShopStatus("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Project 2: one Google sign-in shared by every page that needs it —
  // calling useGoogleAuth() here once (instead of separately inside
  // FittingRoomPage and MyLooksPage) avoids rendering two independent
  // "Sign in with Google" buttons with two different auth states.
  const auth = useGoogleAuth();

  // My Closet in Firestore for signed-in users: on sign-in, merge the
  // server copy with this browser's (nothing is lost either way), then
  // save every change back -- debounced so a burst of hearts is one write.
  const closetSyncReady = useRef(false);

  // Closet boards (My Looks): the user's own named boards. useState with
  // a lazy initializer reads localStorage once; the effect below writes
  // every change back (and the save effect further down syncs them).
  const [boards, setBoards] = useState(() => readBoards());
  useEffect(() => {
    writeBoards(boards);
  }, [boards]);

  useEffect(() => {
    closetSyncReady.current = false;
    if (!auth.isSignedIn || !auth.idToken) return;
    let cancelled = false;
    fetchServerCloset(auth.idToken)
      .then((server) => {
        if (cancelled) return;
        const merged = mergeClosets({ ids: readClosetIds(), items: readItemsMap(), boards: readBoards() }, server, readRemovedIds());
        setBoards(merged.boards);
        writeItemsMap(merged.items);
        clearRemovedIds();
        setInspirationItems(readInspirationItems());
        setFavoriteIds(merged.ids);
        closetSyncReady.current = true;
      })
      .catch(() => {}); // offline / server error: keep the local closet
    return () => {
      cancelled = true;
    };
  }, [auth.isSignedIn, auth.idToken]);

  useEffect(() => {
    if (!auth.isSignedIn || !auth.idToken || !closetSyncReady.current) return;
    const timer = setTimeout(() => {
      saveServerCloset(auth.idToken, { ids: favoriteIds, items: readItemsMap(), boards }).catch(() => {});
    }, 800);
    return () => clearTimeout(timer);
  }, [favoriteIds, inspirationItems, boards, auth.isSignedIn, auth.idToken]);

  // Saved AI looks (Firestore users/{uid}/savedLooks). Lifted here, not
  // kept inside My Looks, so the Fitting Room's closet can show them too
  // and a look saved there appears in both places right away.
  const [savedLooks, setSavedLooks] = useState([]);
  const [savedLooksStatus, setSavedLooksStatus] = useState("idle"); // idle | loading | done | error

  useEffect(() => {
    if (!auth.isSignedIn || !auth.idToken) {
      setSavedLooks([]);
      setSavedLooksStatus("idle");
      return;
    }
    let cancelled = false;
    setSavedLooksStatus("loading");
    apiFetch("/api/looks/saved", { idToken: auth.idToken })
      .then(({ looks }) => {
        if (cancelled) return;
        setSavedLooks(Array.isArray(looks) ? looks : []);
        setSavedLooksStatus("done");
      })
      .catch(() => {
        if (!cancelled) setSavedLooksStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [auth.isSignedIn, auth.idToken]);

  // Save one generated look; returns the saved look (with its Firestore
  // id) so the caller can show "Saved" and offer "+ Add to board".
  async function handleSaveLook(look) {
    const { id } = await apiFetch("/api/looks/saved", {
      idToken: auth.idToken,
      method: "POST",
      body: JSON.stringify({ look }),
    });
    const saved = { ...look, id, savedAt: new Date().toISOString() };
    setSavedLooks((current) => [saved, ...current]);
    trackEvent({ category: "Engagement", action: "Saved Look", label: "My Closet" });
    return saved;
  }

  async function handleRemoveLook(id) {
    await apiFetch(`/api/looks/saved/${id}`, { idToken: auth.idToken, method: "DELETE" });
    setSavedLooks((current) => current.filter((look) => look.id !== id));
  }

  function handleToggleFavorite(product) {
    const willFavorite = !favoriteIds.includes(product.id);
    setFavoriteIds((currentIds) =>
      currentIds.includes(product.id)
        ? currentIds.filter((id) => id !== product.id) // remove
        : [...currentIds, product.id] // add
    );
    trackEvent({
      category: "Engagement",
      action: willFavorite ? "Favorited Product" : "Unfavorited Product",
      label: product.name,
    });
  }

  // Save/unsave an item that isn't in the app's catalogs (e.g. a product
  // Find Similar Styles found online): keep its details for My Looks,
  // then toggle it like any other favorite.
  function handleToggleExternalItem(item) {
    saveExternalItem(item);
    setInspirationItems(readInspirationItems());
    handleToggleFavorite(item);
  }

  // Everything currently in My Closet, from all three sources -- what
  // Find Similar Styles offers to search from.
  const likedItems = [...PRODUCTS, ...shopProducts, ...inspirationItems].filter(
    (item, index, all) => favoriteIds.includes(item.id) && all.findIndex((other) => other.id === item.id) === index
  );

  return (
    <HashRouter>
      <RouteTracker />
      <Navbar activePage="app" wide />

      <div className="spa-shell-wide">
        <SpaTabs />

        <Routes>
          <Route
            path="/"
            element={
              <FittingRoomPage
                photo={photo}
                onPhotoSelected={setPhoto}
                selectedProducts={selectedProducts}
                onToggleSelectedProduct={handleToggleSelectedProduct}
                onRemoveSelectedProduct={handleRemoveSelectedProduct}
                onSetSelectedProducts={handleSetSelectedProducts}
                favoriteIds={favoriteIds}
                onToggleFavorite={handleToggleFavorite}
                likedItems={likedItems}
                onToggleExternalItem={handleToggleExternalItem}
                auth={auth}
                photoAnalyses={photoAnalyses}
                onAnalysesAdded={handleAnalysesAdded}
                boards={boards}
                onBoardsChange={setBoards}
                savedLooks={savedLooks}
                onSaveLook={handleSaveLook}
              />
            }
          />
          <Route
            path="/shop"
            element={
              <ShopPage
                products={shopProducts}
                status={shopStatus}
                error={shopError}
                selectedProduct={selectedProduct}
                selectedProductIds={selectedProducts.map((item) => item.id)}
                onSelectProduct={handleToggleSelectedProduct}
                favoriteIds={favoriteIds}
                onToggleFavorite={handleToggleFavorite}
                auth={auth}
                closetItems={likedItems}
                onToggleExternalItem={handleToggleExternalItem}
              />
            }
          />
          <Route
            path="/photos"
            element={
              <GooglePhotosPage
                auth={auth}
                photoAnalyses={photoAnalyses}
                onAnalysesAdded={handleAnalysesAdded}
                activePhoto={photo}
                onPhotoSelected={setPhoto}
              />
            }
          />
          <Route path="/saved-looks" element={<SavedLooksPage onSetSelectedProducts={handleSetSelectedProducts} />} />
          <Route
            path="/my-looks"
            element={
              <MyLooksPage
                favoriteIds={favoriteIds}
                onToggleFavorite={handleToggleFavorite}
                selectedProduct={selectedProduct}
                selectedProductIds={selectedProducts.map((item) => item.id)}
                onSelectProduct={handleToggleSelectedProduct}
                onTryLook={handleSetSelectedProducts}
                auth={auth}
                shopProducts={shopProducts}
                inspirationItems={inspirationItems}
                boards={boards}
                onBoardsChange={setBoards}
                savedLooks={savedLooks}
                savedLooksStatus={savedLooksStatus}
                onRemoveLook={handleRemoveLook}
              />
            }
          />
        </Routes>
      </div>
      {/* Names each agent while it works (services/agentActivity.js). */}
      <AgentActivityToasts />
      <SiteFooter />
    </HashRouter>
  );
}
