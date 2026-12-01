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
 *
 * POST /api/shop/search
 *   Body: { query }
 *   "Search for items": a real Google Shopping search (agents/shopScout.js).
 *   Works signed in or not -- the Fitting Room's "Add more Styles" uses it
 *   too. Daily limits: per account when signed in, per IP address when not.
 *
 * POST /api/shop/discover
 *   Body: { closetItems }
 *   "Suggested for you": ShopScout plans searches from this shopper's
 *   profile, runs two of them at random and returns real products.
 *   Signed-in only, with a daily limit.
 */
import { Router } from "express";
import { fetchMockShopProducts } from "../services/mockShopService.js";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { runShopCurator } from "../agents/shopCurator.js";
import { consumeDailyQuota, consumeIpQuota } from "../services/usageLimits.js";
import { searchStores, discoverForShopper } from "../agents/shopScout.js";
import { optionalAuthToken } from "../middleware/verifyAuthToken.js";

const SHOP_PICKS_DAILY_LIMIT = Number(process.env.SHOP_PICKS_DAILY_LIMIT) || 20;
const SHOP_SEARCH_DAILY_LIMIT = Number(process.env.SHOP_SEARCH_DAILY_LIMIT) || 30;
const SHOP_SEARCH_GUEST_DAILY_LIMIT = Number(process.env.SHOP_SEARCH_GUEST_DAILY_LIMIT) || 8;
const SHOP_DISCOVER_DAILY_LIMIT = Number(process.env.SHOP_DISCOVER_DAILY_LIMIT) || 12;

// Only the fields the agents need, size-capped.
function cleanClosetItems(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 40).map((item) => ({
    id: String(item?.id || "").slice(0, 100),
    name: String(item?.name || "").slice(0, 120),
    category: String(item?.category || "").slice(0, 40),
    price: Number(item?.price) || null,
  }));
}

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

router.post("/search", optionalAuthToken, async (req, res) => {
  const query = String(req.body?.query || "");
  if (!query.trim()) return res.status(400).json({ error: "Type what you're looking for first." });
  const quota = req.user
    ? await consumeDailyQuota(req.user.uid, "shopSearch", SHOP_SEARCH_DAILY_LIMIT)
    : consumeIpQuota(req.ip, "shopSearch", SHOP_SEARCH_GUEST_DAILY_LIMIT);
  if (!quota.allowed) {
    return res.status(429).json({
      error: req.user ? "You've searched real stores a lot today -- try again tomorrow." : "Sign in to keep searching real stores today.",
    });
  }
  try {
    res.json(await searchStores({ query }));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.post("/discover", verifyAuthToken, async (req, res) => {
  const quota = await consumeDailyQuota(req.user.uid, "shopDiscover", SHOP_DISCOVER_DAILY_LIMIT);
  if (!quota.allowed) {
    return res.status(429).json({ error: "Suggestions have refreshed enough for today -- try again tomorrow." });
  }
  try {
    res.json(await discoverForShopper({ uid: req.user.uid, closetItems: cleanClosetItems(req.body?.closetItems) }));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

export default router;
