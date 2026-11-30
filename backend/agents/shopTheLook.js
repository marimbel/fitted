/**
 * agents/shopTheLook.js
 *
 * Shop the Look -- turns one look the agents recommended into REAL
 * products you can buy today, with prices, using retrieval-augmented
 * generation: retrieve live candidates from Google Shopping, then let
 * Gemini choose among them (it never invents a product or a price).
 *
 *   1. QueryPlanner (code)  -- one Google Shopping query per piece of the
 *      look, built from the piece's name plus the shopper's answers
 *      (who it's for, favourite colour, fabric), at most MAX_PIECES.
 *   2. ShoppingSearch (tool) -- runs them in parallel through
 *      services/shoppingSearchService.js (SerpApi, cached 6 hours).
 *   3. BudgetFilter (code)  -- when the shopper gave a budget, keeps
 *      candidates within each piece's share of it (same splitBudget the
 *      Planner uses); if nothing fits, keeps the cheapest few and says so.
 *   4. Ranker (Gemini)      -- scores how well each candidate matches the
 *      piece and the request (1-10) with a one-line reason. Code then
 *      keeps confident matches only (applyMatchRules from similarStyles).
 *
 * Returns the pieces with their matches, the cheapest total, and a trace
 * for the UI. `deps` lets tests swap in fakes for every external call.
 */
import { generateStructured } from "../services/geminiService.js";
import { searchGoogleShopping } from "../services/shoppingSearchService.js";
import { findProduct } from "../data/products.js";
import { splitBudget } from "./tools.js";
import { applyMatchRules } from "./similarStyles.js";
import { similarRankingSchema } from "./schemas.js";

export const MAX_PIECES = 3;
export const MATCHES_PER_PIECE = 3;

/** Words from the request that make a search more specific. */
function preferenceWords(styleRequest = {}) {
  const must = (styleRequest.mustHaves || []).join(" ").toLowerCase();
  const pick = (label) => {
    const m = must.match(new RegExp(`${label}:\\s*([a-z ,/-]+)`));
    return m ? m[1].split(/[,/]/)[0].trim() : "";
  };
  const gender = /\bfor men\b|\bmen's\b/.test(must) ? "men's" : /\bfor women\b|\bwomen's\b/.test(must) ? "women's" : "";
  return { gender, color: pick("colors?"), fabric: pick("fabrics?") };
}

/** Step 1 (pure code, unit-tested): one search phrase per piece. */
export function planPieceQueries(look, styleRequest) {
  const { gender, color, fabric } = preferenceWords(styleRequest);
  return (look.productIds || [])
    .map((id) => findProduct(id))
    .filter(Boolean)
    .slice(0, MAX_PIECES)
    .map((piece, index) => {
      const words = [gender, color && color !== "no preference" ? color : "", fabric && fabric !== "no preference" ? fabric : "", piece.name];
      return { index, piece, query: words.filter(Boolean).join(" ").replace(/\s+/g, " ").trim() };
    });
}

/** Step 3 (pure code, unit-tested): keep candidates within a piece's budget share. */
export function filterByBudget(results, cap) {
  if (!cap) return { kept: results, overBudget: false };
  const within = results.filter((r) => r.priceValue !== null && r.priceValue <= cap);
  if (within.length > 0) return { kept: within, overBudget: false };
  const cheapest = [...results].filter((r) => r.priceValue !== null).sort((a, b) => a.priceValue - b.priceValue).slice(0, 4);
  return { kept: cheapest, overBudget: true };
}

export async function runShopTheLook({ look, styleRequest = {}, uid }, deps = {}) {
  const { generate = generateStructured, searchShopping = searchGoogleShopping, now = () => Date.now() } = deps;
  const trace = [];
  const step = async (agent, action, fn) => {
    const startedAt = now();
    try {
      const { result, detail } = await fn();
      trace.push({ agent, action, detail, ms: now() - startedAt, status: "ok" });
      return result;
    } catch (err) {
      trace.push({ agent, action, detail: err.message, ms: now() - startedAt, status: "error" });
      throw err;
    }
  };

  // 1. QueryPlanner
  const plans = await step("QueryPlanner", "Plan one search per piece", async () => {
    const result = planPieceQueries(look, styleRequest);
    if (result.length === 0) throw new Error("This look has no catalog pieces to shop for.");
    return { result, detail: result.map((p) => `"${p.query}"`) };
  });

  // Budget share per piece (0 = no budget given).
  const caps = styleRequest.budget > 0 ? splitBudget({ budget: styleRequest.budget, categories: plans.map((p) => p.piece.category) }) : {};

  // 2. ShoppingSearch + 3. BudgetFilter
  const searched = await step("ShoppingSearch", "Search Google Shopping for each piece", async () => {
    const settled = await Promise.allSettled(plans.map((p) => searchShopping(p.query)));
    const result = plans.map((plan, i) => {
      const results = settled[i].status === "fulfilled" ? settled[i].value.results : [];
      const cap = caps[plan.piece.category] || 0;
      const { kept, overBudget } = filterByBudget(results, cap);
      return { ...plan, cap, overBudget, results: kept, error: settled[i].status === "rejected" ? settled[i].reason.message : null };
    });
    if (result.every((r) => r.error)) throw new Error(result[0].error);
    return {
      result,
      detail: result.map((r) =>
        r.error ? `"${r.query}": failed (${r.error})` : `"${r.query}": ${r.results.length} products${r.cap ? ` under $${r.cap}` : ""}${r.overBudget ? " (none under budget; cheapest shown)" : ""}`
      ),
    };
  });

  const candidatesById = new Map();
  searched.forEach((s) => s.results.forEach((r) => candidatesById.set(`p${s.index}-${r.id}`, { ...r, id: `p${s.index}-${r.id}`, piece: s.index })));

  // 4. Ranker -- Gemini picks among the retrieved products only.
  const byPiece = await step("Ranker", "Choose the closest real products", async () => {
    if (candidatesById.size === 0) return { result: new Map(), detail: ["no products came back"] };
    const pieces = searched.map((s) => ({ item: s.index, name: s.piece.name, category: s.piece.category }));
    const list = [...candidatesById.values()].map((c) => ({ id: c.id, forItems: [c.piece], title: c.title, price: c.price, store: c.store }));
    const out = await generate(
      [
        {
          text:
            "You are a personal shopper. The shopper wants: " +
            JSON.stringify({ occasion: styleRequest.occasion, budget: styleRequest.budget, mustHaves: styleRequest.mustHaves, avoid: styleRequest.avoid }) +
            "\nPieces of the look:\n" + JSON.stringify(pieces) +
            "\nReal products found on Google Shopping (only match a product to the item in its forItems):\n" + JSON.stringify(list) +
            "\nFor each good match give forItem, candidateId, a score 1-10 (10 = exactly the right piece and fits the request) " +
            "and a one-sentence reason. Skip poor matches and anything on the avoid list. Write a one-sentence summary.",
        },
      ],
      similarRankingSchema,
      { label: "ShopTheLook.Ranker", uid }
    );
    const allowed = (out.matches || []).filter((m) => candidatesById.get(m.candidateId)?.piece === m.forItem);
    const result = applyMatchRules(allowed, candidatesById, { maxPerItem: MATCHES_PER_PIECE });
    const kept = [...result.values()].reduce((n, l) => n + l.length, 0);
    return { result, detail: [`kept ${kept} of ${candidatesById.size} products`] };
  });

  const pieces = searched.map((s) => ({
    piece: { id: s.piece.id, name: s.piece.name, category: s.piece.category, price: s.piece.price },
    query: s.query,
    budgetCap: s.cap || null,
    overBudget: s.overBudget,
    matches: (byPiece.get(s.index) || []).map(({ id, title, price, priceValue, store, link, image, score, reason }) => ({ id, title, price, priceValue, store, link, image, score, reason })),
  }));
  const cheapestTotal = pieces.every((p) => p.matches.length)
    ? Math.round(pieces.reduce((sum, p) => sum + Math.min(...p.matches.map((m) => m.priceValue ?? Infinity)), 0))
    : null;

  return { lookName: look.name, pieces, cheapestTotal: Number.isFinite(cheapestTotal) ? cheapestTotal : null, searchesUsed: plans.length, trace };
}
