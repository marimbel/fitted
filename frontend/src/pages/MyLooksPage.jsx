import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ProductCard from "../components/ProductCard.jsx";
import { BoardBar, BoardPicker, boardActions } from "../components/ClosetBoards.jsx";
import { PRODUCTS } from "../data/products.js";

/**
 * MyLooksPage.jsx
 *
 * Two things live here now:
 *
 *   1. Project 1's favorited single products — `favoriteIds` is just an
 *      array of product id strings (lifted state, owned by App.jsx),
 *      so this page filters the full catalog down to the matching
 *      products every render. A favorite can now come from EITHER
 *      catalog -- the local data/products.js (Fitting Room) or the
 *      live Mock Shop API (Shop page, see App.jsx) -- so both are
 *      combined before filtering by id, otherwise a Mock Shop product
 *      favorited from Shop would silently vanish here.
 *   2. Project 2's saved AI-generated looks — persisted in Firestore
 *      (users/{uid}/savedLooks), so they survive a refresh and follow the
 *      Google account to any device. They're loaded once in App.jsx
 *      (lifted state) and passed in as `savedLooks`, because the Fitting
 *      Room's closet shows the same looks.
 *   3. Closet boards -- the user's own named boards ("Work Clothes",
 *      "Date Night"...). Pick a board tab to see only what's on it, and
 *      use "+ Add to board" under any item or look. `boards` lives in
 *      App.jsx (lifted state); every change goes through onBoardsChange.
 */
export default function MyLooksPage({ favoriteIds, onToggleFavorite, selectedProduct, onSelectProduct, auth, shopProducts, inspirationItems = [], boards = [], onBoardsChange = () => {}, savedLooks = [], savedLooksStatus: status = "idle", onRemoveLook = async () => {}, selectedProductIds = [], onTryLook = () => {} }) {
  const navigate = useNavigate();
  // Which board tab is showing (null = everything saved).
  const [activeBoardId, setActiveBoardId] = useState(null);
  const activeBoard = boards.find((b) => b.id === activeBoardId) || null;

  // A saved item can come from three places: the Fitting Room's local
  // catalog, the Shop (Mock Shop API), or the Inspiration page (stored in
  // localStorage, see services/closetStorage.js).
  const allProducts = [...PRODUCTS, ...shopProducts, ...inspirationItems];
  const favoriteProducts = allProducts.filter(
    (product, index, all) => favoriteIds.includes(product.id) && all.findIndex((other) => other.id === product.id) === index
  );

  // Board changes (shared with the Fitting Room's closet, see ClosetBoards.boardActions).
  const actions = boardActions(boards, onBoardsChange);
  function handleCreateBoard(name, firstEntry) {
    const board = actions.create(name, firstEntry);
    if (!firstEntry) setActiveBoardId(board.id);
  }
  function handleRenameBoard(boardId, name) {
    actions.rename(boardId, name);
  }
  function handleDeleteBoard(boardId) {
    actions.remove(boardId);
    setActiveBoardId(null);
  }
  function handleToggleOnBoard(boardId, listKey, id) {
    actions.toggle(boardId, listKey, id);
  }
  const visibleProducts = activeBoard ? favoriteProducts.filter((p) => activeBoard.itemIds.includes(p.id)) : favoriteProducts;


  async function handleRemoveLook(id) {
    try {
      await onRemoveLook(id);
    } catch {
      // Leave the list as-is — the user can try again.
    }
  }

  return (
    <div>
      <div className="fitting-room-heading">
        <h1>My Closet</h1>
        <p>Pieces and looks you've saved, organized into your boards.</p>
      </div>

      {favoriteProducts.length === 0 && savedLooks.length === 0 && status !== "loading" ? (
        <div className="my-looks-empty">
          <h2 className="h4">Your closet is waiting.</h2>
          <p>Save pieces you love and they'll appear here.</p>
          <Link to="/shop" className="btn-fitted btn-dark mt-2">
            Browse the Shop
          </Link>
        </div>
      ) : (
        <>
          <BoardBar
            boards={boards}
            activeBoardId={activeBoardId}
            onSelect={setActiveBoardId}
            onCreate={(name) => handleCreateBoard(name)}
            onRename={handleRenameBoard}
            onDelete={handleDeleteBoard}
          />

          {activeBoard && visibleProducts.length === 0 && (
            <p className="style-request-status">Nothing on "{activeBoard.name}" yet. Use "+ Add to board" under any saved piece or look.</p>
          )}

          {visibleProducts.length > 0 && (
            <div className="row g-3 g-lg-4">
              {visibleProducts.map((product) => (
                <div className="col-6 col-lg-4 col-xl-3" key={product.id}>
                  <ProductCard
                    product={product}
                    isSelected={selectedProductIds.includes(product.id) || selectedProduct?.id === product.id}
                    isFavorite={favoriteIds.includes(product.id)}
                    onSelect={() => onSelectProduct(product)}
                    onToggleFavorite={() => onToggleFavorite(product)}
                  />
                  <BoardPicker
                    boards={boards}
                    kind="item"
                    id={product.id}
                    onToggle={(boardId) => handleToggleOnBoard(boardId, "itemIds", product.id)}
                    onCreate={(name) => handleCreateBoard(name, { listKey: "itemIds", id: product.id })}
                  />
                </div>
              ))}
            </div>
          )}

          {auth?.isSignedIn && (
            <div className="saved-looks-section">
              <h2 className="h5 mt-3">Saved Looks</h2>
              {status === "loading" && <p className="style-request-status">Loading your saved looks…</p>}
              {status === "error" && <p className="style-request-error">Couldn't load saved looks.</p>}

              {status === "done" && savedLooks.length === 0 && (
                <p className="style-request-status">
                  No saved looks yet — generate some in the Fitting Room and save one.
                </p>
              )}

              <div className="look-results-grid">
                {savedLooks.filter((look) => !activeBoard || activeBoard.lookIds.includes(look.id)).map((look) => {
                  const products = look.productIds.map((id) => PRODUCTS.find((p) => p.id === id)).filter(Boolean);
                  const total = products.reduce((sum, p) => sum + p.price, 0);
                  return (
                    <div className="look-card" key={look.id}>
                      <h4 className="h6">{look.name || look.title || "Saved look"}</h4>
                      <ul className="look-card-items">
                        {products.map((product) => (
                          <li key={product.id}>
                            {product.name} — ${product.price}
                          </li>
                        ))}
                      </ul>
                      <p className="look-card-total">Total: ${total}</p>
                      <p className="look-card-reasoning">{look.reasoning}</p>
                      <BoardPicker
                        boards={boards}
                        kind="look"
                        id={look.id}
                        onToggle={(boardId) => handleToggleOnBoard(boardId, "lookIds", look.id)}
                        onCreate={(name) => handleCreateBoard(name, { listKey: "lookIds", id: look.id })}
                      />
                      <button
                        type="button"
                        className="btn-fitted btn-dark btn-sm mt-2 me-2"
                        disabled={products.length === 0}
                        onClick={() => {
                          onTryLook(products);
                          navigate("/");
                        }}
                      >
                        Try on in the Fitting Room
                      </button>
                      <button type="button" className="btn-fitted btn-outline btn-sm mt-2" onClick={() => handleRemoveLook(look.id)}>
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
