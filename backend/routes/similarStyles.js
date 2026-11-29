/**
 * routes/similarStyles.js
 *
 * POST /api/similar-styles
 *   Body: { likedItems: [{ id, name, category, image }] }   (1-6 items)
 *   Runs the Find Similar Styles agent (agents/similarStyles.js) and
 *   returns { groups, summary, searchesUsed, trace }.
 *
 * Signed-in only, like look generation and StyleScout: each request uses
 * Gemini calls and Google Shopping searches from a limited quota.
 */
import { Router } from "express";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { runFindSimilar, MAX_LIKED } from "../agents/similarStyles.js";
import { consumeDailyQuota } from "../services/usageLimits.js";

// Runs per user per UTC day (each run uses up to 4 Google Shopping searches).
const DAILY_LIMIT = Number(process.env.FIND_SIMILAR_DAILY_LIMIT) || 3;

const router = Router();

router.post("/", verifyAuthToken, async (req, res) => {
  const likedItems = Array.isArray(req.body?.likedItems) ? req.body.likedItems : [];
  const cleaned = likedItems
    .filter((item) => item && (item.image || item.name))
    .slice(0, MAX_LIKED)
    .map((item) => ({
      id: String(item.id || ""),
      name: String(item.name || "").slice(0, 120),
      category: String(item.category || "").slice(0, 60),
      image: typeof item.image === "string" && /^https?:\/\//.test(item.image) ? item.image : "",
    }));
  if (cleaned.length === 0) {
    return res.status(400).json({ error: "Heart at least one item first, then try Find Similar Styles." });
  }
  const quota = await consumeDailyQuota(req.user.uid, "findSimilar", DAILY_LIMIT);
  if (!quota.allowed) {
    return res.status(429).json({
      error: `You've used Find Similar Styles ${quota.limit} times today -- try again tomorrow.`,
    });
  }
  try {
    res.json({ ...(await runFindSimilar({ likedItems: cleaned, uid: req.user.uid })), runsLeftToday: quota.used === null ? null : quota.limit - quota.used });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

export default router;
