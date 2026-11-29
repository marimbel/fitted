/**
 * agents/tools.js
 *
 * The tools the Planner agent can call. The Planner (a Gemini call, see
 * orchestrator.js) never touches data directly: it returns tool calls --
 * a tool name plus JSON arguments, the same shape as function calling --
 * and this file executes them in plain, testable code.
 *
 *   searchCatalog  { category?, maxPrice?, keywords? } -> matching products
 *   splitBudget    { budget, categories }              -> a price cap per category
 *   recallMemory   {}                                  -> what past runs taught us
 *
 * TOOL_DESCRIPTIONS is shown to the Planner so it knows what exists.
 * Adding a tool = one entry there + one function in TOOLS.
 */
import { PRODUCTS } from "../data/products.js";

export const TOOL_DESCRIPTIONS = [
  {
    name: "searchCatalog",
    description: "Find catalog products. args: category (Tops|Bottoms|Dresses|Outerwear|Shoes, optional), maxPrice (number, optional), keywords (array of words to match in the product name, optional).",
  },
  {
    name: "splitBudget",
    description: "Divide the total budget across the categories a look needs. args: budget (number), categories (array of category names).",
  },
  {
    name: "recallMemory",
    description: "Get lessons from this user's previous looks (what critics flagged before, their earlier Style DNA). args: none.",
  },
];

// Typical share of an outfit budget by category (normalized per call).
const BUDGET_WEIGHTS = { Outerwear: 0.4, Dresses: 0.5, Bottoms: 0.25, Tops: 0.2, Shoes: 0.25 };

export function searchCatalog({ category, maxPrice, keywords } = {}) {
  const words = (keywords || []).map((w) => String(w).toLowerCase()).filter(Boolean);
  return PRODUCTS.filter((p) => {
    if (category && p.category.toLowerCase() !== String(category).toLowerCase()) return false;
    if (typeof maxPrice === "number" && maxPrice > 0 && p.price > maxPrice) return false;
    if (words.length && !words.some((w) => p.name.toLowerCase().includes(w))) return false;
    return true;
  }).map(({ id, name, category: c, price }) => ({ id, name, category: c, price }));
}

export function splitBudget({ budget, categories } = {}) {
  const cats = (categories || []).filter((c) => BUDGET_WEIGHTS[c] !== undefined);
  if (!budget || budget <= 0 || cats.length === 0) return {};
  const total = cats.reduce((sum, c) => sum + BUDGET_WEIGHTS[c], 0);
  return Object.fromEntries(cats.map((c) => [c, Math.round((budget * BUDGET_WEIGHTS[c]) / total)]));
}

/**
 * Run the Planner's tool calls. Unknown tools and bad arguments become
 * `error` entries rather than exceptions, so one bad call never stops the
 * pipeline (and the error shows up in the trace).
 */
export function executeToolCalls(toolCalls, { memory } = {}) {
  const TOOLS = {
    searchCatalog,
    splitBudget,
    recallMemory: () => ({ lessons: memory?.lessons || [], previousStyleDna: memory?.styleDna?.summary || null }),
  };
  return (toolCalls || []).slice(0, 6).map((call) => {
    const fn = TOOLS[call.tool];
    if (!fn) return { tool: call.tool, args: call.args, error: `Unknown tool "${call.tool}"` };
    let args = call.args || {};
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        return { tool: call.tool, args, error: "Arguments were not valid JSON" };
      }
    }
    try {
      return { tool: call.tool, args, output: fn(args) };
    } catch (err) {
      return { tool: call.tool, args, error: err.message };
    }
  });
}

/** Products the tool calls surfaced -- LookBuilder's shortlist. */
export function shortlistFromToolResults(results) {
  const seen = new Map();
  results
    .filter((r) => r.tool === "searchCatalog" && Array.isArray(r.output))
    .forEach((r) => r.output.forEach((p) => seen.set(p.id, p)));
  return [...seen.values()];
}
