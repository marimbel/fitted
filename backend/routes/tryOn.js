/**
 * routes/tryOn.js
 *
 * POST /api/try-on
 *   Body: { personImageBase64, productImageUrl }
 *   Runs the real Vertex AI Virtual Try-On model (services/
 *   virtualTryOnService.js) and returns one real generated image, in
 *   whatever pose was in personImageBase64 -- there's no "angle"
 *   parameter on this model, so this always produces a front-on result
 *   when given a front photo.
 *
 *   Takes the product's image URL directly (not a product id), so it
 *   works identically whether the product came from Fitted's own
 *   curated catalog (data/products.js) or the live Shop page (Shopify
 *   Mock Shop, routes/shop.js) -- this route doesn't need to know or
 *   care which catalog a product came from.
 *
 * POST /api/try-on/imagine-angle
 *   Body: { frontImageBase64, mimeType, angle }  (angle: "side" | "back")
 *   Runs services/imaginedAngleService.js -- Gemini SPECULATIVELY
 *   imagining what that same person/outfit might look like from the
 *   given angle, since no API can derive a real one from a single
 *   front photo. The frontend (TryOnPanel.jsx) always labels whatever
 *   this returns "AI-imagined," never as a real photo.
 *
 * Both routes are signed-in only, like StyleScout and look generation
 * -- these are real, billed Gemini/Vertex AI calls, not free endpoints.
 */
import express, { Router } from "express";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { generateTryOnImage } from "../services/virtualTryOnService.js";
import { generateImaginedAngle } from "../services/imaginedAngleService.js";
import { fetchImageAsBase64, fetchPublicImageAsBase64 } from "../utils/fetchImage.js";
import { SAMPLE_MODELS, MODELS_DIR, isSampleModel, readSampleModelBase64 } from "../services/sampleModels.js";
import { consumeIpQuota } from "../services/usageLimits.js";

// Guests get a few free try-ons a day (each is a billed Vertex AI call).
const GUEST_TRYON_DAILY_LIMIT = Number(process.env.GUEST_TRYON_DAILY_LIMIT) || 3;

const router = Router();

router.post("/", verifyAuthToken, async (req, res) => {
  try {
    const { personImageBase64, productImageUrl } = req.body;
    if (!personImageBase64 || !productImageUrl) {
      return res.status(400).json({ error: "personImageBase64 and productImageUrl are required" });
    }

    const productImageBase64 = await fetchImageAsBase64(productImageUrl);
    const result = await generateTryOnImage({ personImageBase64, productImageBase64 });
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// The sample model photos, for guests who try Fitted without signing in.
router.use("/models", express.static(MODELS_DIR, { maxAge: "7d", fallthrough: false }));
router.get("/sample-models", (req, res) => res.json({ models: SAMPLE_MODELS, dailyLimit: GUEST_TRYON_DAILY_LIMIT }));

/**
 * POST /api/try-on/guest
 *   Body: { modelId, productImageUrl }
 *   Virtual try-on without signing in. The person image is always one of
 *   the sample models (read from disk by id, never uploaded), the
 *   product image must be a public https image, and each IP address gets
 *   GUEST_TRYON_DAILY_LIMIT tries a day. One piece per call.
 */
router.post("/guest", async (req, res) => {
  const { modelId, productImageUrl } = req.body || {};
  if (!isSampleModel(modelId) || !productImageUrl) {
    return res.status(400).json({ error: "Pick a sample model and a piece to try on." });
  }
  const quota = consumeIpQuota(req.ip, "guestTryOn", GUEST_TRYON_DAILY_LIMIT);
  if (!quota.allowed) {
    return res.status(429).json({ error: `That's all ${GUEST_TRYON_DAILY_LIMIT} free try-ons for today. Sign in with Google to keep going.` });
  }
  try {
    const [personImageBase64, productImageBase64] = await Promise.all([
      readSampleModelBase64(modelId),
      fetchPublicImageAsBase64(productImageUrl),
    ]);
    const result = await generateTryOnImage({ personImageBase64, productImageBase64 });
    res.json({ ...result, freeTriesLeft: GUEST_TRYON_DAILY_LIMIT - quota.used });
  } catch (err) {
    // Our own messages ("That product image link isn't allowed.") are safe
    // to show; anything else (network, Vertex) gets a plain message.
    const ours = /^(That |Product |Pick )/.test(err.message);
    console.warn("guest try-on failed:", err.message);
    res.status(502).json({ error: ours ? err.message : "Couldn't try that piece on right now. Try another piece, or sign in." });
  }
});

router.post("/imagine-angle", verifyAuthToken, async (req, res) => {
  try {
    const { frontImageBase64, mimeType, angle } = req.body;
    if (!frontImageBase64 || !angle) {
      return res.status(400).json({ error: "frontImageBase64 and angle are required" });
    }

    const result = await generateImaginedAngle({ frontImageBase64, mimeType, angle });
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

export default router;
