/**
 * closetStorage.js
 *
 * Saves "My Closet" in the browser's localStorage so it survives page
 * reloads AND is shared between the React app (app.html) and the plain
 * HTML/JS Inspiration page (inspiration.html), which saves items into
 * the same two keys from public/js/inspiration.js.
 *
 *   fitted.closet.ids    JSON array of saved product ids -- the same
 *                        `favoriteIds` state App.jsx already keeps.
 *   fitted.closet.items  JSON object { id: {id, name, category, price,
 *                        image} } for saved items that aren't in the
 *                        app's own catalogs (Inspiration photos), so My
 *                        Looks can still show them.
 *
 * PROJECT 2+: once accounts sync a closet to Firestore, these two
 * functions are the only place that needs to change.
 *
 * Every read is wrapped in try/catch: localStorage can be unavailable
 * (private browsing, blocked storage) and the app must still work, just
 * without remembering the closet.
 */
const IDS_KEY = "fitted.closet.ids";
const ITEMS_KEY = "fitted.closet.items";

function readJson(key, fallback) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

/** The saved product ids, e.g. ["p03", "insp-fall-3f9a1c2b4d"]. */
export function readClosetIds() {
  const ids = readJson(IDS_KEY, []);
  return Array.isArray(ids) ? ids : [];
}

export function writeClosetIds(ids) {
  try {
    window.localStorage.setItem(IDS_KEY, JSON.stringify(ids));
  } catch {
    // Storage full or blocked -- the closet just won't persist.
  }
}

/** Items saved from the Inspiration page, as product-shaped objects. */
export function readInspirationItems() {
  const items = readJson(ITEMS_KEY, {});
  return items && typeof items === "object" ? Object.values(items) : [];
}

/**
 * Save (or forget) the details of an item that isn't in the app's own
 * catalogs -- an Inspiration photo or a product Find Similar Styles found
 * online -- so My Looks can still show it. The saved/unsaved state itself
 * is `favoriteIds` (App.jsx).
 */
export function saveExternalItem(item) {
  const items = readJson(ITEMS_KEY, {});
  items[item.id] = item;
  try {
    window.localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch {
    // storage full or blocked
  }
}

/** All saved item details, keyed by id (for syncing to the server). */
export function readItemsMap() {
  const items = readJson(ITEMS_KEY, {});
  return items && typeof items === "object" ? items : {};
}

/** Replace the saved item details (used after merging with the server copy). */
export function writeItemsMap(items) {
  try {
    window.localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch {
    // storage full or blocked
  }
}

/** Ids un-hearted on the Inspiration page since the last sync. */
export function readRemovedIds() {
  const ids = readJson("fitted.closet.removed", []);
  return Array.isArray(ids) ? ids : [];
}

export function clearRemovedIds() {
  try {
    window.localStorage.removeItem("fitted.closet.removed");
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------
// Closet boards: the user's own named boards in My Looks ("Work Clothes",
// "Date Night"...). Each board lists saved item ids and saved look ids.
// Stored with the rest of the closet (and synced to Firestore for
// signed-in users, see closetSync.js).
// ---------------------------------------------------------------------
const BOARDS_KEY = "fitted.closet.boards";

/** All boards: [{ id, name, itemIds: [], lookIds: [] }]. */
export function readBoards() {
  const boards = readJson(BOARDS_KEY, []);
  return Array.isArray(boards) ? boards : [];
}

export function writeBoards(boards) {
  try {
    window.localStorage.setItem(BOARDS_KEY, JSON.stringify(boards));
  } catch {
    // Storage full or blocked (private mode): boards just won't persist.
  }
}

// ---------------------------------------------------------------------
// Try-on hand-off: the Inspiration page (plain HTML/JS) can't reach the
// React app's state, so its "Try it on" button leaves the item here and
// opens the Fitting Room, which picks it up once on load (App.jsx) and
// puts it in the try-on queue.
// ---------------------------------------------------------------------
const TRYON_QUEUE_KEY = "fitted.tryon.queue";

/** Items waiting to be tried on (and forget them, so it only happens once). */
export function takePendingTryOn() {
  const items = readJson(TRYON_QUEUE_KEY, []);
  try {
    window.localStorage.removeItem(TRYON_QUEUE_KEY);
  } catch {
    // ignore
  }
  return Array.isArray(items) ? items.filter((item) => item && item.id && item.image) : [];
}

// ---------------------------------------------------------------------
// Pieces the user removed from the Fitting Room with the X on a card.
// Only hides them there: they stay in the Shop, catalog and My Closet.
// ---------------------------------------------------------------------
const HIDDEN_KEY = "fitted.fittingroom.hidden";

export function readHiddenIds() {
  const ids = readJson(HIDDEN_KEY, []);
  return Array.isArray(ids) ? ids : [];
}

export function writeHiddenIds(ids) {
  try {
    window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(ids));
  } catch {
    // storage full or blocked -- hidden cards just come back on reload
  }
}
