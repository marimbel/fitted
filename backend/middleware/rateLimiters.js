/**
 * middleware/rateLimiters.js
 *
 * Request rate limiting (express-rate-limit) -- the app-level answer
 * to "what about someone hammering our endpoints?". Each limiter
 * counts requests per client IP inside a time window and answers
 * 429 Too Many Requests once the limit is passed, before the request
 * reaches any route code (and so before it can cost a Gemini / Vertex
 * AI / Firestore call).
 *
 * Two limiters, used in app.js / routes/auth.js:
 *   apiLimiter  - a generous ceiling on everything under /api, there to
 *                 stop a runaway script, not to get in a real user's way
 *   authLimiter - a much tighter one on creating accounts / signing in,
 *                 the endpoints worth protecting from brute-force and
 *                 mass sign-ups
 *
 * This is one layer, not the whole story: Cloud Run itself absorbs
 * traffic spikes by scaling (and caps cost with its max-instances
 * setting), and Firebase Authentication throttles repeated bad password
 * attempts on its own side. A large, distributed (true DDoS) attack is
 * handled in front of the app -- Google Cloud Armor on a load balancer
 * -- not in Express.
 */
import rateLimit from "express-rate-limit";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export const apiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 1000,
  standardHeaders: "draft-8", // tells well-behaved clients how long to back off
  legacyHeaders: false,
  message: { error: "Too many requests — please slow down and try again shortly." },
});

export const authLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts — please wait a few minutes and try again." },
});
