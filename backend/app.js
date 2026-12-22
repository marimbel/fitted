/**
 * app.js
 *
 * Entry point for the Fitted backend. This is a single Express app —
 * per the Project 2 proposal review feedback, the ADK agents run
 * in-process here rather than as a separate Cloud Run service.
 *
 * Route responsibilities (see routes/ for each):
 *   /api/auth    - who is signed in (Google or email/password ID
 *                  tokens), email/password register + login, and the
 *                  user's saved preferences
 *   /api/photos  - Google Photos Picker + Gemini photo analysis
 *   /api/audio   - audio upload + Gemini voice-request parsing
 *   /api/looks   - run the agent pipeline, save/read recommended looks
 *   /api/style-search - StyleScout: visual-similarity search against
 *                  the product catalog (Vertex AI embeddings + Gemini
 *                  curation), independent of the /api/looks pipeline
 *   /api/shop    - the standalone Shop page's catalog, fetched live
 *                  from Shopify's Mock Shop (a real external commerce
 *                  API) instead of data/products.js
 *   /api/try-on  - real Vertex AI Virtual Try-On image generation
 *                  (one call per angle-photo the user supplies)
 *
 * TODO (Project 2 core workflow, in build order — see the roadmap):
 *   1. Wire up real Google auth verification (middleware/verifyGoogleToken.js)
 *   2. Wire up the Google Photos Picker service (services/googlePhotosService.js)
 *   3. Wire up Gemini photo + audio analysis (services/geminiService.js)
 *   4. Wire up the ADK agent pipeline (agents/orchestrator.js)
 *   5. Wire up Firestore reads/writes (config/firestore.js)
 */
import express from "express";
import cors from "cors";
import "dotenv/config";
import path from "path";
import { fileURLToPath } from "url";

import authRoutes from "./routes/auth.js";
import photosRoutes from "./routes/photos.js";
import audioRoutes from "./routes/audio.js";
import looksRoutes from "./routes/looks.js";
import logsRoutes from "./routes/logs.js";
import styleSearchRoutes from "./routes/styleSearch.js";
import shopRoutes from "./routes/shop.js";
import tryOnRoutes from "./routes/tryOn.js";
import similarStylesRoutes from "./routes/similarStyles.js";
import closetRoutes from "./routes/closet.js";
import { apiLimiter } from "./middleware/rateLimiters.js";

// ESM doesn't have __dirname built in the way CommonJS does -- this is
// the standard way to reconstruct it, needed below to point express at
// the frontend's build output on disk.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();

// Cloud Run sets PORT for you at deploy time; 8080 is just the local default.
const PORT = process.env.PORT || 8080;

// Cloud Run puts exactly one Google proxy in front of this app, which
// passes the real visitor's address along in the X-Forwarded-For
// header. Trusting that one hop makes req.ip the visitor's IP rather
// than the proxy's -- which the rate limiters below depend on (without
// it, every visitor would look like the same client).
app.set("trust proxy", 1);

app.use(cors());
app.use(express.json({ limit: "15mb" })); // photos/audio can be sizable as base64

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// Rate limit everything under /api (see middleware/rateLimiters.js).
// Registered before the routes so a blocked request never reaches them.
app.use("/api", apiLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/photos", photosRoutes);
app.use("/api/audio", audioRoutes);
app.use("/api/looks", looksRoutes);
app.use("/api/logs", logsRoutes);
app.use("/api/style-search", styleSearchRoutes);
app.use("/api/shop", shopRoutes);
app.use("/api/try-on", tryOnRoutes);
app.use("/api/similar-styles", similarStylesRoutes);
app.use("/api/closet", closetRoutes);

// An over-limit upload (e.g. a huge recording) would otherwise get Express's
// HTML error page, which the frontend can't show as a message.
app.use((err, req, res, next) =>
  err?.type === "entity.too.large"
    ? res.status(413).json({ error: "That upload is too large. Try a smaller file or a shorter recording." })
    : next(err)
);

// Serve the built frontend (frontend/dist) as static files, AFTER the
// /api routes above so those always win. This only matters for the
// single-container Cloud Run deployment (see the root Dockerfile) --
// in local dev the frontend runs on its own Vite server (port 5173)
// and frontend/dist usually doesn't exist, so express.static here
// simply finds nothing and every request falls through to the 404
// below, same as if this block weren't here at all.
//
// Fitted is a multi-page app (app/login/about/contact/...), not a
// single-page app with client-side routing on the server side, so no
// catch-all "serve index.html for everything" route is needed --
// express.static already serves /about.html, /app.html, etc. by their
// real filenames; "/" is redirected to the app just below.
const frontendDist = path.join(__dirname, "../frontend/dist");

// There is no marketing home page any more: the app is the front door.
// "/" and the retired pages redirect to it, so old links and bookmarks
// (including /index.html and /architecture.html) still land somewhere useful.
app.get(["/", "/index.html", "/architecture.html"], (req, res) => {
  const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
  res.redirect(302, "/app.html" + query);
});

app.use(express.static(frontendDist));

app.listen(PORT, () => {
  console.log(`Fitted backend listening on port ${PORT}`);
});
