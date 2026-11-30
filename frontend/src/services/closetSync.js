import { apiFetch } from "./apiClient.js";

/**
 * closetSync.js -- keeps My Closet in Firestore for signed-in users
 * (backend routes/closet.js), so it follows them to other devices.
 *
 * mergeClosets() is the rule when a user signs in: keep everything saved
 * on EITHER side (union of ids, server details filled in by local ones),
 * so nothing saved before signing in is lost -- except items the user
 * un-hearted on the Inspiration page since (`removedIds`).
 */
export function fetchServerCloset(idToken) {
  return apiFetch("/api/closet", { idToken });
}

export function saveServerCloset(idToken, closet) {
  return apiFetch("/api/closet", { idToken, method: "PUT", body: JSON.stringify(closet) });
}

export function mergeClosets(local, server, removedIds = []) {
  const removed = new Set(removedIds);
  const ids = [...new Set([...(server.ids || []), ...(local.ids || [])])].filter((id) => !removed.has(id));
  const items = { ...(server.items || {}), ...(local.items || {}) };
  removed.forEach((id) => delete items[id]);
  return { ids, items, boards: mergeBoards(local.boards, server.boards) };
}

/**
 * Boards from both sides: same board id -> one board with the union of
 * its items and looks (this browser's name wins); otherwise both kept.
 */
export function mergeBoards(localBoards = [], serverBoards = []) {
  const byId = new Map();
  [...(serverBoards || []), ...(localBoards || [])].forEach((board) => {
    const existing = byId.get(board.id);
    byId.set(board.id, {
      id: board.id,
      name: board.name || existing?.name || "Board",
      itemIds: [...new Set([...(existing?.itemIds || []), ...(board.itemIds || [])])],
      lookIds: [...new Set([...(existing?.lookIds || []), ...(board.lookIds || [])])],
    });
  });
  return [...byId.values()];
}
