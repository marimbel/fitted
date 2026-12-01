/**
 * routes/looks.js
 *
 * POST /api/looks/generate
 *   Body: { photoAnalyses, styleRequest } — runs the full agent
 *   pipeline (agents/orchestrator.js) and returns the generated
 *   looks plus the critique trace (how many loop iterations, what
 *   LookCritic flagged each round).
 *
 * GET    /api/looks/saved      -> read users/{uid}/savedLooks
 * POST   /api/looks/saved      -> save one look (My Looks, persisted)
 * DELETE /api/looks/saved/:id  -> remove a saved look
 * POST   /api/looks/shop       -> Shop the Look: real products + prices
 *                                 for one look (agents/shopTheLook.js)
 */
import { Router } from "express";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { runOrchestrator } from "../agents/orchestrator.js";
import { db } from "../config/firestore.js";
import { runShopTheLook } from "../agents/shopTheLook.js";
import { consumeDailyQuota } from "../services/usageLimits.js";

// Shop the Look runs per user per UTC day (each uses up to 3 Google
// Shopping searches from the shared SerpApi quota).
// Every generated look now runs Shop the Look automatically (3 per
// generation), so the limit allows about 6 generations a day. Repeated
// pieces are free: shoppingSearchService caches each query for 6 hours.
const SHOP_LOOK_DAILY_LIMIT = Number(process.env.SHOP_LOOK_DAILY_LIMIT) || 18;

const router = Router();

router.post("/generate", verifyAuthToken, async (req, res) => {
  try {
    const { photoAnalyses, styleRequest } = req.body;
    if (!photoAnalyses?.length || !styleRequest) {
      return res.status(400).json({ error: "photoAnalyses (non-empty) and styleRequest are required" });
    }

    const result = await runOrchestrator({ uid: req.user.uid, photoAnalyses, styleRequest });
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

/**
 * POST /api/looks/generate-stream -- same body and result as /generate,
 * but streamed as Server-Sent Events so the app can show each agent step
 * live: "step-start" / "step" events while the Orchestrator works, then a
 * final "result" (or "error") event. Read with fetch() + a stream reader
 * (EventSource can't send a POST body or an auth header).
 */
router.post("/generate-stream", verifyAuthToken, async (req, res) => {
  const { photoAnalyses, styleRequest } = req.body;
  if (!photoAnalyses?.length || !styleRequest) {
    return res.status(400).json({ error: "photoAnalyses (non-empty) and styleRequest are required" });
  }
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  // Comment lines keep proxies from closing a quiet connection during long model calls.
  const heartbeat = setInterval(() => res.write(": keep-alive\n\n"), 15000);
  try {
    await runOrchestrator({ uid: req.user.uid, photoAnalyses, styleRequest }, { onEvent: send });
  } catch (err) {
    send({ type: "error", error: err.message });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
});

router.get("/saved", verifyAuthToken, async (req, res) => {
  try {
    const snapshot = await db.collection(`users/${req.user.uid}/savedLooks`).get();
    const looks = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    res.json({ looks });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.post("/saved", verifyAuthToken, async (req, res) => {
  try {
    const { look } = req.body;
    if (!look) return res.status(400).json({ error: "look is required" });

    const docRef = await db.collection(`users/${req.user.uid}/savedLooks`).add({
      ...look,
      savedAt: new Date().toISOString(),
    });
    res.json({ id: docRef.id });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.delete("/saved/:id", verifyAuthToken, async (req, res) => {
  try {
    await db.collection(`users/${req.user.uid}/savedLooks`).doc(req.params.id).delete();
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

/**
 * POST /api/looks/shop
 *   Body: { look: { name, productIds }, styleRequest }
 *   Finds real products like each piece of the look on Google Shopping and
 *   returns them with prices (retrieval first, then Gemini chooses).
 */
router.post("/shop", verifyAuthToken, async (req, res) => {
  const look = req.body?.look;
  if (!look || !Array.isArray(look.productIds) || look.productIds.length === 0) {
    return res.status(400).json({ error: "A look with productIds is required." });
  }
  const quota = await consumeDailyQuota(req.user.uid, "shopTheLook", SHOP_LOOK_DAILY_LIMIT);
  if (!quota.allowed) {
    return res.status(429).json({ error: `You've used Shop the Look ${quota.limit} times today -- try again tomorrow.` });
  }
  try {
    const cleanLook = { name: String(look.name || "Look").slice(0, 120), productIds: look.productIds.map(String).slice(0, 6) };
    res.json(await runShopTheLook({ look: cleanLook, styleRequest: req.body.styleRequest || {}, uid: req.user.uid }));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

export default router;
