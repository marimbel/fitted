/**
 * routes/audio.js
 *
 * POST /api/audio/parse
 *   Body: { audioBase64, mimeType } — a clip recorded live by the frontend's
 *   useVoiceRecorder (MediaRecorder API). The clip is checked (missing,
 *   unsupported format, damaged, too large/short), parsed by Gemini, and
 *   Gemini's answer is checked before it is returned as { styleRequest }.
 *   Errors are { error } with a plain-language message:
 *   400 bad/missing/short audio, 413 too large, 415 unsupported format,
 *   422 no speech heard, 429 Gemini busy, 502 Gemini failed/unreadable.
 *
 * POST /api/audio/parse-guest
 *   Same as /parse, for shoppers who aren't signed in: no account, so
 *   nothing is saved to Firestore, and each IP address gets
 *   GUEST_VOICE_DAILY_LIMIT recordings a day.
 *
 * GET /api/audio/recent
 *   The signed-in user's last few parsed requests (users/{uid}/styleRequests),
 *   newest first -- for "Recommend looks based on my past searches".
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
import { consumeIpQuota } from "../services/usageLimits.js";
import { verifyAuthToken } from "../middleware/verifyAuthToken.js";
import { db } from "../config/firestore.js";
import { parseVoiceRequest, parseTextRequest } from "../services/geminiService.js";

const router = Router();

const AUDIO_TYPES = ["audio/webm", "audio/mp4", "audio/ogg", "audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/aac", "audio/flac"];
const MAX_BYTES = 10 * 1024 * 1024; // a 60s clip is under 2 MB; this also fits app.js's 15 MB body limit
const MIN_BYTES = 1000;

// Allow unsigned requests only when local testing is explicitly enabled.
const allowLocalVoiceTesting = process.env.AUDIO_DEV_AUTH_BYPASS === "true" && process.env.NODE_ENV !== "production";

// Returns [status, message] if the upload is unusable, otherwise null.
function checkUpload(audioBase64, type) {
  if (typeof audioBase64 !== "string" || !audioBase64) return [400, "No recording was received. Please record again."];
  if (!AUDIO_TYPES.includes(type)) return [415, `This audio format (${type || "unknown"}) isn't supported. Please record again in Chrome or Safari.`];
  if (audioBase64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) return [400, "The recording appears to be damaged. Please record again."];
  const bytes = Buffer.byteLength(audioBase64, "base64");
  if (bytes > MAX_BYTES) return [413, "This recording is too large (limit 10 MB). Try a shorter recording."];
  if (bytes < MIN_BYTES) return [400, "That recording was too short to understand. Please record again."];
  return null;
}

const cleanList = (list) => (Array.isArray(list) ? list.filter((item) => typeof item === "string" && item.trim()) : []);

// Shared by /parse (signed in) and /parse-guest (not signed in).
const handleParse = async (req, res) => {
  const { audioBase64, mimeType } = req.body || {};
  const type = String(mimeType || "").split(";")[0].trim().toLowerCase(); // drop ";codecs=..."
  const problem = checkUpload(audioBase64, type);
  if (problem) return res.status(problem[0]).json({ error: problem[1] });

  let result;
  try {
    result = await parseVoiceRequest(req.user?.uid || null, audioBase64, type);
  } catch (err) {
    console.error("Voice request parsing failed:", err.message); // real reason stays in the server log
    if (err.status === 429 || /\b429\b|quota|rate.?limit/i.test(err.message)) {
      return res.status(429).json({ error: "Gemini is busy right now. Wait a moment and try again." });
    }
    const unreadable = err instanceof SyntaxError;
    return res.status(502).json({
      error: unreadable ? "Gemini sent back something we couldn't read. Please try again." : "We couldn't process your recording with Gemini. Please try again.",
    });
  }

  if (typeof result?.rawTranscript !== "string") {
    return res.status(502).json({ error: "Gemini sent back something we couldn't read. Please try again." });
  }
  if (!result.rawTranscript.trim()) {
    return res.status(422).json({ error: "We couldn't hear any speech in that recording. Please record again, closer to your microphone." });
  }
  res.json({ styleRequest: { ...result, budget: result.budget > 0 ? result.budget : 0, mustHaves: cleanList(result.mustHaves), avoid: cleanList(result.avoid) } });
};

router.post("/parse", allowLocalVoiceTesting ? (req, _res, next) => {
  req.user = { uid: "local-dev" };
  next();
} : verifyAuthToken, handleParse);

const GUEST_VOICE_DAILY_LIMIT = Number(process.env.GUEST_VOICE_DAILY_LIMIT) || 5;
router.post("/parse-guest", (req, res, next) => {
  const quota = consumeIpQuota(req.ip, "guestVoice", GUEST_VOICE_DAILY_LIMIT);
  if (!quota.allowed) {
    return res.status(429).json({ error: `That's all ${GUEST_VOICE_DAILY_LIMIT} free voice requests for today. Sign in with Google to keep recording.` });
  }
  req.user = null;
  next();
}, handleParse);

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

router.get("/recent", verifyAuthToken, async (req, res) => {
  try {
    const snap = await db.collection(`users/${req.user.uid}/styleRequests`).orderBy("parsedAt", "desc").limit(5).get();
    const requests = snap.docs.map((doc) => {
      const { rawTranscript = "", occasion = "", budget = 0, mustHaves = [], avoid = [], formality = 3, weather = "", parsedAt } = doc.data();
      return { id: doc.id, rawTranscript, occasion, budget, mustHaves, avoid, formality, weather, parsedAt };
    });
    res.json({ requests });
  } catch (err) {
    res.status(502).json({ error: "Couldn't load your past searches. Please try again." });
  }
});

export default router;
