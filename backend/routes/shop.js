/**
 * routes/shop.js
 *
 * GET /api/shop/products
 *   Returns Fitted's standalone Shop page catalog, sourced live from
 *   Shopify's Mock Shop (see services/mockShopService.js) -- a real
 *   external commerce API, not data stored in this repo. Public, same
 *   as browsing the Shop page itself (no sign-in required).
 *
 * POST /api/shop/picks
 *   Body: { closetItems: [{ id, name, category, price }] }
 *   "Picked for you": the ShopCurator agent (agents/shopCurator.js) ranks
 *   the Shop catalog for this shopper from their closet, their LookBuilder
 *   answers and their past style requests. Signed-in only (it reads the
 *   user's Firestore profile and calls Gemini), with a daily limit.
 */
import { Router } from "express";
import { fetchMockShopProducts } from "../services/mockShopService.js";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { runShopCurator } from "../agents/shopCurator.js";
import { consumeDailyQuota } from "../services/usageLimits.js";

const SHOP_PICKS_DAILY_LIMIT = Number(process.env.SHOP_PICKS_DAILY_LIMIT) || 20;

const router = Router();

router.get("/products", async (req, res) => {
  try {
    const products = await fetchMockShopProducts();
    res.json({ products });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.post("/picks", verifyAuthToken, async (req, res) => {
  const raw = Array.isArray(req.body?.closetItems) ? req.body.closetItems : [];
  // Only the fields the agent needs, size-capped.
  const closetItems = raw.slice(0, 40).map((item) => ({
    id: String(item?.id || "").slice(0, 100),
    name: String(item?.name || "").slice(0, 120),
    category: String(item?.category || "").slice(0, 40),
    price: Number(item?.price) || null,
  }));
  const quota = await consumeDailyQuota(req.user.uid, "shopPicks", SHOP_PICKS_DAILY_LIMIT);
  if (!quota.allowed) {
    return res.status(429).json({ error: "Picked for you has refreshed enough for today -- try again tomorrow." });
  }
  try {
    res.json(await runShopCurator({ uid: req.user.uid, closetItems }));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

export default router;
