import { useState } from "react";

/**
 * ClosetBoards.jsx
 *
 * The user's own named boards in My Looks ("Work Clothes", "Date
 * Night", "Dresses"...). Two small, reusable pieces:
 *
 *   <BoardBar>    - the row of board tabs above My Looks: "All saved",
 *                   one tab per board (with its count), and "+ New board"
 *                   to name a new one. The active board can be renamed
 *                   or deleted.
 *   <BoardPicker> - a compact "Add to board" menu under an item or a
 *                   saved look: tick the boards it belongs on, or make a
 *                   new board right there.
 *
 * Both are "dumb" components: the boards array and every change live in
 * App.jsx (persisted in localStorage and synced to Firestore through
 * closetSync.js), passed down as props.
 *
 * A board: { id, name, itemIds: string[], lookIds: string[] }
 */

// Quick-start names offered when the user has no boards yet.
export const SUGGESTED_BOARDS = ["Work Clothes", "Date Night", "Dresses", "Weekend", "Vacation", "Workout"];

/** A new, empty board with a unique id. */
export function makeBoard(name) {
  return { id: `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: name.trim().slice(0, 40), itemIds: [], lookIds: [] };
}

/**
 * The board changes My Looks and the Fitting Room both need, in one
 * place. Each one builds a NEW boards array (never mutates the old one)
 * and hands it to onChange, so React sees the change and re-renders.
 *
 *   const actions = boardActions(boards, onBoardsChange);
 *   actions.create("Date Night", { listKey: "itemIds", id: "p05" });
 */
export function boardActions(boards, onChange) {
  return {
    // New board; optionally put one item or look on it straight away.
    // Returns the new board so the caller can switch to it.
    create(name, firstEntry) {
      const board = makeBoard(name);
      if (firstEntry) board[firstEntry.listKey] = [firstEntry.id];
      onChange([...boards, board]);
      return board;
    },
    rename(boardId, name) {
      onChange(boards.map((b) => (b.id === boardId ? { ...b, name: name.trim().slice(0, 40) } : b)));
    },
    remove(boardId) {
      onChange(boards.filter((b) => b.id !== boardId));
    },
    // Add the id to the board if it isn't there yet, otherwise remove it.
    toggle(boardId, listKey, id) {
      onChange(
        boards.map((b) =>
          b.id !== boardId ? b : { ...b, [listKey]: b[listKey].includes(id) ? b[listKey].filter((x) => x !== id) : [...b[listKey], id] }
        )
      );
    },
  };
}

/**
 * Props:
 *   boards        - all boards
 *   activeBoardId - null for "All saved", or a board id
 *   onSelect      - (boardId | null) => void
 *   onCreate      - (name) => void
 *   onRename      - (boardId, name) => void
 *   onDelete      - (boardId) => void
 */
export function BoardBar({ boards, activeBoardId, onSelect, onCreate, onRename, onDelete }) {
  const [isNaming, setIsNaming] = useState(false);
  const [newName, setNewName] = useState("");
  const activeBoard = boards.find((b) => b.id === activeBoardId);

  // Form submit handler: create the board, then go back to the "+" button.
  function handleCreate(event) {
    event.preventDefault();
    if (!newName.trim()) return;
    onCreate(newName);
    setNewName("");
    setIsNaming(false);
  }

  return (
    <div className="board-bar">
      <div className="board-tabs" role="tablist" aria-label="Closet boards">
        <button type="button" role="tab" aria-selected={!activeBoardId} className={`board-tab${!activeBoardId ? " is-active" : ""}`} onClick={() => onSelect(null)}>
          All saved
        </button>
        {boards.map((board) => (
          <button
            type="button"
            role="tab"
            key={board.id}
            aria-selected={activeBoardId === board.id}
            className={`board-tab${activeBoardId === board.id ? " is-active" : ""}`}
            onClick={() => onSelect(board.id)}
          >
            {board.name} <span className="board-count">{board.itemIds.length + board.lookIds.length}</span>
          </button>
        ))}
        {isNaming ? (
          <form className="board-new-form" onSubmit={handleCreate}>
            <input
              autoFocus
              className="board-new-input"
              value={newName}
              maxLength={40}
              placeholder="Board name"
              aria-label="New board name"
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => event.key === "Escape" && setIsNaming(false)}
            />
            <button type="submit" className="board-tab is-active">Add</button>
          </form>
        ) : (
          <button type="button" className="board-tab board-tab-new" onClick={() => setIsNaming(true)}>
            + New board
          </button>
        )}
      </div>

      {boards.length === 0 && !isNaming && (
        <div className="board-suggestions">
          <span>Start a board:</span>
          {SUGGESTED_BOARDS.map((name) => (
            <button type="button" key={name} className="board-suggestion" onClick={() => onCreate(name)}>
              {name}
            </button>
          ))}
        </div>
      )}

      {activeBoard && (
        <div className="board-actions">
          <button
            type="button"
            className="board-action"
            onClick={() => {
              const name = window.prompt("Rename board", activeBoard.name);
              if (name && name.trim()) onRename(activeBoard.id, name);
            }}
          >
            Rename
          </button>
          <button
            type="button"
            className="board-action"
            onClick={() => {
              if (window.confirm(`Delete the board "${activeBoard.name}"? Saved pieces stay in your closet.`)) onDelete(activeBoard.id);
            }}
          >
            Delete board
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Props:
 *   boards   - all boards
 *   kind     - "item" | "look" (which id list on the board to change)
 *   id       - the item or look id
 *   onToggle - (boardId) => void, add/remove this id on that board
 *   onCreate - (name) => void, make a new board AND put this id on it
 */
export function BoardPicker({ boards, kind, id, onToggle, onCreate }) {
  const [isOpen, setIsOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const listKey = kind === "look" ? "lookIds" : "itemIds";
  const onCount = boards.filter((b) => b[listKey].includes(id)).length;

  return (
    <div className="board-picker">
      <button type="button" className="board-picker-toggle" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        {onCount > 0 ? `On ${onCount} board${onCount === 1 ? "" : "s"}` : "+ Add to board"}
      </button>
      {isOpen && (
        <div className="board-picker-menu">
          {boards.map((board) => (
            <label key={board.id} className="board-picker-option">
              <input type="checkbox" checked={board[listKey].includes(id)} onChange={() => onToggle(board.id)} />
              {board.name}
            </label>
          ))}
          <form
            className="board-picker-new"
            onSubmit={(event) => {
              event.preventDefault();
              if (!newName.trim()) return;
              onCreate(newName);
              setNewName("");
            }}
          >
            <input value={newName} maxLength={40} placeholder="New board…" aria-label="New board name" onChange={(event) => setNewName(event.target.value)} />
            <button type="submit">Add</button>
          </form>
        </div>
      )}
    </div>
  );
}
