/**
 * routes/audio.js
 *
 * POST /api/audio/parse
 *   Body: { audioBase64, mimeType } — a recorded clip from the
 *   frontend's useVoiceRecorder (MediaRecorder API). Runs it through
 *   geminiService.parseVoiceRequest and returns the structured result.
 *
 * POST /api/audio/parse-text
 *   Body: { text } — the typed sibling of the above (see the Fitting
 *   Room's "Add more Styles" popup, AddStylesModal.jsx), for when the
 *   user types their request instead of recording it. Runs through
 *   geminiService.parseTextRequest and returns the exact same
 *   structured styleRequest shape, so the rest of the app never needs
 *   to know which input method produced it.
 *
 * Reminder from the spec: a fixed set of pre-recorded audio files does
 * NOT satisfy the "audio content" requirement — /parse must be recorded
 * live by the user (which is what useVoiceRecorder does). /parse-text
 * is an additional, text-only convenience alongside that, not a
 * replacement for it.
 */
import { Router } from "express";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { parseVoiceRequest, parseTextRequest } from "../services/geminiService.js";

const router = Router();

router.post("/parse", verifyAuthToken, async (req, res) => {
  try {
    const { audioBase64, mimeType } = req.body;
    if (!audioBase64) return res.status(400).json({ error: "audioBase64 is required" });

    const styleRequest = await parseVoiceRequest(req.user.uid, audioBase64, mimeType);
    res.json({ styleRequest });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.post("/parse-text", verifyAuthToken, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: "text is required" });

    const styleRequest = await parseTextRequest(req.user.uid, text.trim());
    res.json({ styleRequest });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

export default router;
