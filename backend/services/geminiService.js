/**
 * services/geminiService.js
 *
 * Every call to the Gemini API goes through this one file — mirrors the
 * same "single point of integration" idea as Project 1's
 * simulateTryOn() in tryOnService.js. If Gemini's SDK or API shape
 * changes, this is the only file that needs to change.
 *
 * The model name is read from process.env.GEMINI_MODEL (see
 * .env.example), never hard-coded — per the proposal review, verify the
 * exact model identifier in https://aistudio.google.com before the demo.
 */
import { GoogleGenerativeAI } from "@google/generative-ai";
import { GoogleAuth } from "google-auth-library";
import axios from "axios";
import { db } from "../config/firestore.js";
import { photoAnalysisSchema, styleRequestSchema } from "../agents/schemas.js";
import { trackServerEvent } from "./analyticsService.js";
import { logApiCall } from "./loggingService.js";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// ---------------------------------------------------------------------
// Two ways to reach the same Gemini models, picked by GEMINI_BACKEND:
//   (unset)  -> the Gemini API with GEMINI_API_KEY (AI Studio key; its
//               free tier allows 20 requests/day per model)
//   "vertex" -> Gemini on Vertex AI, billed to the Cloud project
//               (GCP_PROJECT_ID) and authorized by the Cloud Run service
//               account -- no API key and no free-tier daily cap.
// Everything else in the app is identical either way.
// ---------------------------------------------------------------------
const USE_VERTEX = (process.env.GEMINI_BACKEND || "").toLowerCase() === "vertex";
const vertexAuth = USE_VERTEX ? new GoogleAuth({ scopes: "https://www.googleapis.com/auth/cloud-platform" }) : null;

/**
 * The @google/generative-ai schema helpers write types in lowercase
 * ("object"); Vertex AI's REST API expects the enum names ("OBJECT").
 * Returns a copy with every `type` upper-cased. Exported for tests.
 */
export function toVertexSchema(schema) {
  if (Array.isArray(schema)) return schema.map(toVertexSchema);
  if (!schema || typeof schema !== "object") return schema;
  const copy = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "type" && typeof value === "string") copy.type = value.toUpperCase();
    else if (key === "properties") copy.properties = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toVertexSchema(v)]));
    else if (key === "items") copy.items = toVertexSchema(value);
    else copy[key] = value;
  }
  return copy;
}

/** One generateContent call on Vertex AI; returns the response text. */
async function generateOnVertex(modelName, parts, generationConfig) {
  const project = process.env.GCP_PROJECT_ID;
  const location = process.env.GEMINI_VERTEX_LOCATION || "global";
  const host = location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${project}/locations/${location}/publishers/google/models/${modelName}:generateContent`;
  const token = (await (await vertexAuth.getClient()).getAccessToken()).token;
  try {
    const { data } = await axios.post(
      url,
      {
        contents: [{ role: "user", parts }],
        generationConfig: { ...generationConfig, responseSchema: toVertexSchema(generationConfig.responseSchema) },
      },
      { headers: { Authorization: `Bearer ${token}` }, timeout: 120000 }
    );
    return (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  } catch (err) {
    // Surface Vertex's own message (e.g. "429 ... quota" or "404 model not found").
    const detail = err.response?.data?.error;
    throw new Error(detail ? `[Vertex AI ${detail.code} ${detail.status}] ${detail.message}` : err.message);
  }
}

/**
 * Shared low-level helper: call Gemini with multimodal input and get
 * back JSON guaranteed to match `schema`. Used both by this file (photo
 * + audio analysis) and by agents/orchestrator.js (StyleAnalyst,
 * LookBuilder, LookCritic) — every structured Gemini call in the app
 * goes through this one function.
 */
export async function generateStructured(parts, schema, meta = {}) {
  // `meta.label` names which agent step / call this is (e.g.
  // "StyleAnalyst", "PhotoAnalysis") for analytics and logs, since this
  // one function is the single choke point every Gemini call in the
  // app goes through. `meta.uid` ties the GA4 event to a real user when
  // we have one; calls not tied to a specific user (none currently, but
  // kept generic for future use) fall back to "server".
  const { label = "GeminiCall", uid = "server", thinkingLevel } = meta;
  const startedAt = Date.now();

  const modelName = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const generationConfig = {
    responseMimeType: "application/json",
    responseSchema: schema,
    // Lower reasoning and a short output help voice requests return sooner.
    ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    ...(label === "VoiceParsing" ? { maxOutputTokens: 512 } : {}),
  };

  try {
    let text;
    if (USE_VERTEX) {
      text = await generateOnVertex(modelName, parts, generationConfig);
    } else {
      const model = genAI.getGenerativeModel({ model: modelName, generationConfig });
      const result = await model.generateContent(parts);
      text = result.response.text();
    }
    const parsed = JSON.parse(text);
    const durationMs = Date.now() - startedAt;

    // Analytics ("how often / by whom") and Logging ("what exactly
    // happened on this request") are two different requirements --
    // both are recorded here, awaited together so they're reliably
    // sent before this function (and the request handling it) returns.
    await Promise.all([
      trackServerEvent("gemini_api_call", { label, duration_ms: durationMs, status: "success" }, uid),
      logApiCall({ source: "backend", api: "gemini", event: label, detail: { durationMs, status: "success" } }),
    ]);

    return parsed;
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    await Promise.all([
      trackServerEvent("gemini_api_call", { label, duration_ms: durationMs, status: "error" }, uid),
      logApiCall({ source: "backend", api: "gemini", event: label, detail: { durationMs }, error: err.message }),
    ]);
    // The full Google error is in Cloud Logging (above); users get a short,
    // readable message instead of the raw API dump.
    throw friendlyGeminiError(err);
  }
}

/**
 * Turns Gemini's long technical errors into one readable sentence for the
 * app. Exported for tests.
 */
export function friendlyGeminiError(err) {
  const message = err?.message || String(err);
  let friendly = null;
  if (/429|quota|Too Many Requests/i.test(message)) {
    friendly = "Fitted's AI has reached its usage limit for now. Please try again later.";
  } else if (/503|overloaded|high demand|UNAVAILABLE/i.test(message)) {
    friendly = "Gemini is very busy right now. Please try again in a minute.";
  } else if (/404|no longer available|not found/i.test(message) && /model/i.test(message)) {
    friendly = "The AI model setting on the server is out of date (GEMINI_MODEL).";
  } else if (/API key|PERMISSION_DENIED|403/i.test(message)) {
    friendly = "The server's Gemini API key isn't working. Check GEMINI_API_KEY and billing.";
  }
  if (!friendly) return err;
  const wrapped = new Error(friendly);
  wrapped.cause = err;
  return wrapped;
}

/**
 * A short, safe description of one Gemini call -- what was sent (input
 * types and sizes, prompt, schema), which model answered, how long it
 * took and where the result was saved. Returned to the browser as
 * `geminiCall` so the UI can show "how this used the Gemini API"
 * (the raw image/audio bytes are NOT included, only their size).
 */
function describeGeminiCall({ label, parts, schemaName, durationMs, firestorePath }) {
  return {
    api: USE_VERTEX ? "Gemini on Vertex AI · generateContent" : "Gemini API · models.generateContent",
    model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
    label,
    inputs: parts.map((part) =>
      part.inlineData
        ? { type: part.inlineData.mimeType, sizeKb: Math.round((part.inlineData.data.length * 3) / 4 / 1024) }
        : { type: "text/prompt", text: part.text }
    ),
    responseMimeType: "application/json",
    responseSchema: schemaName,
    durationMs,
    firestorePath: firestorePath || null,
  };
}

/**
 * Analyzes a single uploaded/picked outfit photo and returns a
 * structured description (garment types, colors, formality, etc.) that
 * the ADK agents will later use as part of the user's "Style DNA".
 *
 * imageBase64 is the raw base64 image data (no "data:image/...;base64,"
 * prefix — strip that on the frontend before sending).
 */
export async function analyzeOutfitPhoto(uid, imageBase64, mimeType = "image/jpeg") {
  const prompt =
    "You are a fashion stylist analyzing a photo of a person's outfit or " +
    "personal style. Describe the garments you see, the dominant colors, " +
    "how formal the outfit is on a 1-5 scale, a few style keywords " +
    "(e.g. 'minimalist', 'streetwear', 'preppy'), and any notes useful for " +
    "recommending future outfits in a similar style.";

  const parts = [{ inlineData: { data: imageBase64, mimeType } }, { text: prompt }];
  const startedAt = Date.now();
  const analysis = await generateStructured(parts, photoAnalysisSchema, { label: "PhotoAnalysis", uid });
  const durationMs = Date.now() - startedAt;

  const docRef = await db.collection(`users/${uid}/photoAnalyses`).add({
    ...analysis,
    analyzedAt: new Date().toISOString(),
  });

  const geminiCall = describeGeminiCall({
    label: "PhotoAnalysis",
    parts,
    schemaName: "photoAnalysisSchema",
    durationMs,
    firestorePath: `users/${uid}/photoAnalyses/${docRef.id}`,
  });
  return { id: docRef.id, ...analysis, geminiCall };
}

/**
 * Takes a recorded audio clip (from the frontend's useVoiceRecorder,
 * which wraps the browser's MediaRecorder API) and returns a structured
 * style request: what the user is asking for, plus any budget/occasion/
 * weather constraints they mentioned.
 *
 * audioBase64 is the raw base64 audio data, no data-URL prefix.
 */
export async function parseVoiceRequest(uid, audioBase64, mimeType = "audio/webm") {
  const prompt =
    "Listen to this voice recording of someone describing what they want " +
    "to wear. Transcribe it, then extract: the occasion, a budget in USD " +
    "(0 if not mentioned), a list of things they specifically want " +
    "(mustHaves), a list of things to avoid, how formal the outfit should " +
    "be on a 1-5 scale, and the weather/season they mentioned (empty " +
    "string if not mentioned).";

  const parts = [{ inlineData: { data: audioBase64, mimeType } }, { text: prompt }];
  const startedAt = Date.now();
  const styleRequest = await generateStructured(parts, styleRequestSchema, {
    label: "VoiceParsing",
    uid,
    thinkingLevel: "low",
  });
  const durationMs = Date.now() - startedAt;
  const describe = (firestorePath) =>
    describeGeminiCall({ label: "VoiceParsing", parts, schemaName: "styleRequestSchema", durationMs, firestorePath });

  // Guests (uid null) and local tests have no account, so the result is
  // returned without saving it to Firestore.
  if (!uid || uid === "local-dev") return { ...styleRequest, geminiCall: describe(null) };

  const docRef = await db.collection(`users/${uid}/styleRequests`).add({
    ...styleRequest,
    parsedAt: new Date().toISOString(),
  });

  return { id: docRef.id, ...styleRequest, geminiCall: describe(`users/${uid}/styleRequests/${docRef.id}`) };
}

/**
 * The typed-text sibling of parseVoiceRequest, above -- same schema,
 * same Firestore collection, same shape out, just no audio involved.
 * This is what the Fitting Room's "Add more Styles" popup calls when
 * the user types their request instead of recording it (see
 * AddStylesModal.jsx): typing and speaking both end up as the exact
 * same structured styleRequest object, so the rest of the app (the
 * Orchestrator's StyleAnalyst -> LookBuilder <-> LookCritic loop in
 * agents/orchestrator.js) never needs to know which one the user used.
 */
export async function parseTextRequest(uid, text) {
  const prompt =
    `Someone typed this description of what they want to wear: "${text}". ` +
    "Extract: the occasion, a budget in USD (0 if not mentioned), a list " +
    "of things they specifically want (mustHaves), a list of things to " +
    "avoid, how formal the outfit should be on a 1-5 scale, and the " +
    "weather/season they mentioned (empty string if not mentioned). Set " +
    "rawTranscript to the text exactly as given.";

  const styleRequest = await generateStructured([{ text: prompt }], styleRequestSchema, {
    label: "TextRequestParsing",
    uid,
  });

  const docRef = await db.collection(`users/${uid}/styleRequests`).add({
    ...styleRequest,
    parsedAt: new Date().toISOString(),
  });

  return { id: docRef.id, ...styleRequest };
}
