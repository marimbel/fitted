/**
 * routes/closet.js -- My Closet, saved per signed-in user.
 *
 *   GET /api/closet  -> { ids, items, boards }
 *   PUT /api/closet  { ids, items, boards } -> { ok: true }
 *
 * Stored at users/{uid}/closet/main. `ids` is the same list the app keeps
 * as `favoriteIds`; `items` holds details for saved things that aren't in
 * the app's catalogs (Inspiration photos, products found online). Signed-
 * out visitors keep using the browser-only closet (localStorage).
 * `boards` are the user's own named boards ("Work Clothes", "Date
 * Night"...): each lists the saved item ids and saved look ids on it.
 */
import { Router } from "express";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { db } from "../config/firestore.js";

const router = Router();
const MAX_ITEMS = 500;
const MAX_BOARDS = 30;
const closetRef = (uid) => db.collection(`users/${uid}/closet`).doc("main");

/** Keep only the fields the app uses, as strings/numbers, within limits. */
export function sanitizeCloset(body) {
  const ids = (Array.isArray(body?.ids) ? body.ids : [])
    .filter((id) => typeof id === "string" && id.length <= 120)
    .slice(0, MAX_ITEMS);
  const items = {};
  Object.values(body?.items && typeof body.items === "object" ? body.items : {})
    .slice(0, MAX_ITEMS)
    .forEach((item) => {
      if (!item || typeof item.id !== "string") return;
      items[item.id] = {
        id: item.id.slice(0, 120),
        name: String(item.name || "").slice(0, 200),
        category: String(item.category || "").slice(0, 60),
        price: Number(item.price) || 0,
        image: String(item.image || "").slice(0, 1000),
        ...(item.link ? { link: String(item.link).slice(0, 1000) } : {}),
        ...(item.source ? { source: String(item.source).slice(0, 120) } : {}),
      };
    });
  const boards = (Array.isArray(body?.boards) ? body.boards : [])
    .filter((b) => b && typeof b.id === "string" && typeof b.name === "string" && b.name.trim())
    .slice(0, MAX_BOARDS)
    .map((b) => ({
      id: b.id.slice(0, 60),
      name: b.name.trim().slice(0, 40),
      itemIds: (Array.isArray(b.itemIds) ? b.itemIds : []).filter((id) => typeof id === "string").slice(0, MAX_ITEMS),
      lookIds: (Array.isArray(b.lookIds) ? b.lookIds : []).filter((id) => typeof id === "string").slice(0, MAX_ITEMS),
    }));
  return { ids, items, boards };
}

router.get("/", verifyAuthToken, async (req, res) => {
  try {
    const snap = await closetRef(req.user.uid).get();
    res.json(snap.exists ? { boards: [], ...snap.data() } : { ids: [], items: {}, boards: [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put("/", verifyAuthToken, async (req, res) => {
  try {
    await closetRef(req.user.uid).set({ ...sanitizeCloset(req.body), updatedAt: new Date().toISOString() });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
