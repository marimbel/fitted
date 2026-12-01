import { useState } from "react";
import { Link } from "react-router-dom";
import { BoardBar, BoardPicker, boardActions } from "./ClosetBoards.jsx";
import { PRODUCTS } from "../data/products.js";

/**
 * ClosetTray.jsx
 *
 * "My Closet" inside the Fitting Room, right under the Stage: everything
 * the user has saved -- hearted pieces (from the catalog, the Shop, Shop
 * the Look, Find Similar or the Inspiration page), their saved AI looks,
 * and their named boards -- ready to try on without leaving the page.
 *
 *   - The board tabs (BoardBar, the same component My Looks uses) filter
 *     what's shown; new boards can be made right here.
 *   - Each piece can be dragged onto the Stage or added with "Try on",
 *     exactly like a catalog card (same drag payload: the item id).
 *   - "Try this look" puts every piece of a saved look in the try-on
 *     queue at once.
 *   - "+ Add to board" (BoardPicker) under each piece and look.
 *
 * Props:
 *   items          - saved pieces (product-shaped objects), App.jsx's likedItems
 *   savedLooks     - looks saved from "Get AI Style Recommendations"
 *   isSignedIn     - saved looks live in Firestore, so they need sign-in
 *   boards, onBoardsChange - the user's boards (lifted state in App.jsx)
 *   selectedIds    - ids currently in the try-on queue
 *   onToggleItem   - (item) => void, add/remove one piece from the queue
 *   onTryLook      - (products) => void, replace the queue with a look's pieces
 *   onRemoveItem   - optional (item) => void: the X in a piece's corner hides
 *                    it from the Fitting Room (it stays in My Closet)
 */
export default function ClosetTray({ items, savedLooks = [], isSignedIn, boards, onBoardsChange, selectedIds, onToggleItem, onTryLook, onRemoveItem }) {
  // Which board tab is showing (null = everything saved). Local UI state:
  // nothing outside this panel needs to know.
  const [activeBoardId, setActiveBoardId] = useState(null);
  const activeBoard = boards.find((b) => b.id === activeBoardId) || null;
  const actions = boardActions(boards, onBoardsChange);

  const visibleItems = activeBoard ? items.filter((item) => activeBoard.itemIds.includes(item.id)) : items;
  const visibleLooks = activeBoard ? savedLooks.filter((look) => activeBoard.lookIds.includes(look.id)) : savedLooks;

  return (
    <section className="closet-tray" aria-labelledby="closet-tray-title">
      <div className="closet-tray-head">
        <h2 id="closet-tray-title" className="h5">My Closet</h2>
        <p>Drag a saved piece onto the Stage, or press "Try It On". Your boards and saved looks are here too.</p>
        <Link to="/my-looks" className="closet-tray-link">Open My Closet &rarr;</Link>
      </div>

      <BoardBar
        boards={boards}
        activeBoardId={activeBoardId}
        onSelect={setActiveBoardId}
        onCreate={(name) => setActiveBoardId(actions.create(name).id)}
        onRename={actions.rename}
        onDelete={(boardId) => {
          actions.remove(boardId);
          setActiveBoardId(null);
        }}
      />

      {visibleItems.length === 0 && visibleLooks.length === 0 && (
        <p className="style-request-status">
          {activeBoard
            ? `Nothing on "${activeBoard.name}" yet. Use "+ Add to board" under a piece or look.`
            : "Nothing saved yet. Tap the heart on any piece here, in the Shop, in Shop the Look or on the Inspiration page, and it shows up here to try on."}
        </p>
      )}

      {visibleItems.length > 0 && (
        <div className="closet-tray-grid">
          {visibleItems.map((item) => {
            const isQueued = selectedIds.includes(item.id);
            return (
              <div className="closet-tray-item-wrap" key={item.id}>
                {/* Draggable like a ProductCard: the drag payload is the item id,
                    which FittingRoomPage.handleProductDrop resolves back to the item. */}
                <div
                  className={`closet-tray-item${isQueued ? " is-selected" : ""}`}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", item.id);
                    event.dataTransfer.effectAllowed = "copy";
                  }}
                >
                  <div className="closet-tray-item-image">
                    <img src={item.image} alt="" />
                    {onRemoveItem && (
                      <button type="button" className="product-card-remove" onClick={() => onRemoveItem(item)} aria-label={`Remove ${item.name} from the Fitting Room`} title="Remove from the Fitting Room">
                        &times;
                      </button>
                    )}
                  </div>
                  <div className="closet-tray-item-body">
                    <p className="closet-tray-item-name" title={item.name}>{item.name}</p>
                    {item.price ? <p className="closet-tray-item-price">${item.price}</p> : null}
                    <button type="button" className="btn-fitted btn-outline btn-sm w-100" onClick={() => onToggleItem(item)}>
                      {isQueued ? "✓ Trying On" : "Try It On"}
                    </button>
                  </div>
                </div>
                <BoardPicker
                  boards={boards}
                  kind="item"
                  id={item.id}
                  onToggle={(boardId) => actions.toggle(boardId, "itemIds", item.id)}
                  onCreate={(name) => actions.create(name, { listKey: "itemIds", id: item.id })}
                />
              </div>
            );
          })}
        </div>
      )}

      {isSignedIn && visibleLooks.length > 0 && (
        <>
          <h3 className="closet-tray-subhead">Saved looks</h3>
          <div className="closet-tray-looks">
            {visibleLooks.map((look) => {
              // Saved looks list catalog ids; resolve them to the real pieces.
              const pieces = (look.productIds || []).map((id) => PRODUCTS.find((p) => p.id === id)).filter(Boolean);
              return (
                <div className="closet-tray-look" key={look.id}>
                  <p className="closet-tray-look-name">{look.name || look.title || "Saved look"}</p>
                  <div className="closet-tray-look-thumbs">
                    {pieces.map((piece) => (
                      <img key={piece.id} src={piece.image} alt={piece.name} title={piece.name} />
                    ))}
                  </div>
                  <button type="button" className="btn-fitted btn-dark btn-sm w-100" disabled={pieces.length === 0} onClick={() => onTryLook(pieces)}>
                    Try this look
                  </button>
                  <BoardPicker
                    boards={boards}
                    kind="look"
                    id={look.id}
                    onToggle={(boardId) => actions.toggle(boardId, "lookIds", look.id)}
                    onCreate={(name) => actions.create(name, { listKey: "lookIds", id: look.id })}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}

      {!isSignedIn && <p className="selected-product-hint">Sign in to see the looks you've saved.</p>}
    </section>
  );
}
