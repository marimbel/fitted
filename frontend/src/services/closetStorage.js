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
