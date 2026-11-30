/**
 * adk/fitted_stylist/agent.js
 *
 * Fitted's stylist pipeline built with Google's Agent Development Kit
 * (ADK for JavaScript, package @google/adk). This is the same
 * architecture the Express backend runs in backend/agents/orchestrator.js,
 * expressed with ADK's own building blocks so it can be run, inspected
 * and deployed with the ADK tools:
 *
 *   npx adk web .            -> ADK Dev UI (chat, event graph, state, traces)
 *   npx adk deploy cloud_run -> its own Cloud Run service
 *
 * Agent tree (rootAgent):
 *
 *   FittedStylist (SequentialAgent)
 *   ├── StyleAnalyst (LlmAgent)       photos / voice / text  -> state.style_dna
 *   ├── Planner (LlmAgent + tools)    search_catalog, split_budget -> state.plan
 *   ├── BuildCritiqueLoop (LoopAgent, maxIterations 3)
 *   │   ├── LookBuilder (LlmAgent)    -> state.looks
 *   │   ├── CriticPanel (ParallelAgent)
 *   │   │     beforeAgentCallback: code checks the hard rules -> state.rule_check
 *   │   │   ├── ColorCritic      -> state.color_critique
 *   │   │   ├── OccasionCritic   -> state.occasion_critique
 *   │   │   └── StyleFitCritic   -> state.style_fit_critique
 *   │   └── Judge (custom BaseAgent, code only) -> state.critique, escalate on pass
 *   └── Presenter (LlmAgent)          -> stylist notes for the final looks
 *
 * Design rule (same as the backend): the model judges taste, code
 * decides facts. Budget math, real product ids, complete outfits, the
 * avoid list and duplicates are checked by backend/agents/lookRules.js,
 * and the Judge never lets a look that failed a hard rule pass.
 */
import { z } from "zod";
import {
  LlmAgent,
  SequentialAgent,
  LoopAgent,
  ParallelAgent,
  BaseAgent,
  FunctionTool,
  createEvent,
} from "@google/adk";
// Reused straight from the Express backend, so both versions enforce
// exactly the same rules on exactly the same catalog.
import { PRODUCTS } from "../../backend/data/products.js";
import { checkLookRules } from "../../backend/agents/lookRules.js";

// Same default as the Express backend (backend/services/geminiService.js).
// Override with GEMINI_MODEL in fitted_stylist/.env.
const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const MAX_ROUNDS = 3;

// Gemini sometimes answers 503 "high demand" for a few seconds. Retry
// server errors automatically with growing waits (2s, 4s, 8s ... up to
// 20s, about a minute in total) instead of failing the agent. 429 is NOT
// retried: on the free tier it usually means the DAILY quota is used up,
// and retrying would only burn more requests. Passed to every LlmAgent.
const GENERATE_CONFIG = {
  httpOptions: {
    retryOptions: { attempts: 6, initialDelay: 2, maxDelay: 20, httpStatusCodes: [408, 500, 502, 503, 504] },
  },
};

// Small helper: read a value from session state inside an instruction.
const stateJson = (ctx, key, fallback = "none yet") => {
  const value = ctx.state.get(key);
  return value == null ? fallback : JSON.stringify(value, null, 2);
};

// ---------------------------------------------------------------------------
// 1. StyleAnalyst -- understands the person and the request.
//    In the ADK Dev UI you can attach a photo or record audio; Gemini
//    reads them directly (multimodal), along with any typed text.
// ---------------------------------------------------------------------------
const styleDnaSchema = z.object({
  summary: z.string().describe("Two sentences describing this person's style"),
  palette: z.array(z.string()).describe("Colors that suit them"),
  silhouettes: z.array(z.string()),
  keywords: z.array(z.string()),
  request: z.object({
    occasion: z.string(),
    budget: z.number().describe("Budget in USD for ONE outfit; 0 if not given"),
    avoid: z.array(z.string()).describe("Colors, items or materials to avoid"),
  }),
});

const styleAnalyst = new LlmAgent({
  name: "StyleAnalyst",
  model: MODEL,
  generateContentConfig: GENERATE_CONFIG,
  description: "Builds a Style DNA profile and a structured style request from photos, voice and text.",
  instruction:
    "You are StyleAnalyst for Fitted, an AI fashion stylist. Look at every photo the user attached " +
    "(their outfits) and listen to any audio (their spoken request). Combine that with their text " +
    "and return their Style DNA plus the structured request: occasion, budget in USD for one outfit " +
    "(0 if they did not say) and anything to avoid.",
  outputSchema: styleDnaSchema,
  outputKey: "style_dna",
});

// ---------------------------------------------------------------------------
// 2. Planner -- chooses tool calls. ADK runs the tools (real function
//    calling) and feeds the results back to the model.
// ---------------------------------------------------------------------------
const searchCatalog = new FunctionTool({
  name: "search_catalog",
  description: "Search Fitted's product catalog. Returns matching products with id, name, category and price.",
  parameters: z.object({
    category: z.enum(["Tops", "Bottoms", "Dresses", "Outerwear", "Any"]).describe("Category to search"),
    maxPrice: z.number().describe("Highest price to include, in USD; 0 for no limit"),
    keywords: z.array(z.string()).describe("Words to look for in product names; empty for all"),
  }),
  execute: async ({ category, maxPrice, keywords }) => {
    const words = (keywords || []).map((w) => w.toLowerCase());
    const products = PRODUCTS.filter(
      (p) =>
        (category === "Any" || p.category === category) &&
        (!maxPrice || p.price <= maxPrice) &&
        (words.length === 0 || words.some((w) => p.name.toLowerCase().includes(w)))
    ).map(({ id, name, category: c, price }) => ({ id, name, category: c, price }));
    return { count: products.length, products };
  },
});

const BUDGET_WEIGHTS = { Outerwear: 0.4, Dresses: 0.5, Bottoms: 0.25, Tops: 0.2 };
const splitBudget = new FunctionTool({
  name: "split_budget",
  description: "Split an outfit budget into a price cap per category.",
  parameters: z.object({
    budget: z.number().describe("Total budget in USD"),
    categories: z.array(z.string()).describe("Categories the outfit will use"),
  }),
  execute: async ({ budget, categories }) => {
    const total = categories.reduce((sum, c) => sum + (BUDGET_WEIGHTS[c] || 0.2), 0) || 1;
    const caps = {};
    categories.forEach((c) => {
      caps[c] = Math.round((budget * (BUDGET_WEIGHTS[c] || 0.2)) / total);
    });
    return { budget, caps };
  },
});

const planner = new LlmAgent({
  name: "Planner",
  model: MODEL,
  generateContentConfig: GENERATE_CONFIG,
  description: "Plans the search: calls catalog and budget tools, then writes a shortlist.",
  instruction: (ctx) =>
    "You are Planner. Style DNA and request:\n" +
    stateJson(ctx, "style_dna") +
    "\n\nCall split_budget (if there is a budget) and search_catalog for the categories you need. " +
    "Then reply with a short plan: the strategy in one sentence and a shortlist of product ids per category.",
  tools: [searchCatalog, splitBudget],
  outputKey: "plan",
});

// ---------------------------------------------------------------------------
// 3. Build -> critique loop
// ---------------------------------------------------------------------------
const lookSetSchema = z.object({
  looks: z.array(
    z.object({
      title: z.string(),
      productIds: z.array(z.string()).describe("Catalog ids like p05"),
      reasoning: z.string(),
    })
  ),
});

const catalogText = PRODUCTS.map((p) => `${p.id} ${p.name} (${p.category}) $${p.price}`).join("\n");

const lookBuilder = new LlmAgent({
  name: "LookBuilder",
  model: MODEL,
  generateContentConfig: GENERATE_CONFIG,
  description: "Drafts three outfits from the catalog, fixing any issues from the last critique.",
  instruction: (ctx) =>
    "You are LookBuilder. Build exactly 3 different outfits using ONLY these catalog ids:\n" +
    catalogText +
    "\n\nStyle DNA and request:\n" + stateJson(ctx, "style_dna") +
    "\n\nPlanner's plan:\n" + stateJson(ctx, "plan") +
    "\n\nYour previous draft:\n" + stateJson(ctx, "looks") +
    "\n\nCritique of that draft (fix EVERY issue):\n" + stateJson(ctx, "critique"),
  outputSchema: lookSetSchema,
  outputKey: "looks",
  includeContents: "none", // state carries everything it needs
});

const critiqueSchema = z.object({
  verdict: z.enum(["pass", "revise"]),
  issues: z.array(
    z.object({
      lookIndex: z.number(),
      rule: z.string(),
      problem: z.string(),
      fix: z.string(),
    })
  ),
  summary: z.string(),
});

function makeCritic(name, focus, outputKey) {
  return new LlmAgent({
    name,
    model: MODEL,
    generateContentConfig: GENERATE_CONFIG,
    description: `Reviews the looks for ${focus}.`,
    instruction: (ctx) =>
      `You are ${name}. Judge ONLY ${focus}. Return "pass" or "revise" with concrete fixes ` +
      "that name product ids to swap.\n\nStyle DNA and request:\n" + stateJson(ctx, "style_dna") +
      "\n\nLooks:\n" + stateJson(ctx, "looks") +
      "\n\nHard-rule results computed by code (treat as facts):\n" + stateJson(ctx, "rule_check"),
    outputSchema: critiqueSchema,
    outputKey,
    includeContents: "none",
  });
}

// before-agent callback: plain code checks the hard rules BEFORE any
// critic runs, and writes the facts to state for the critics to read.
function checkHardRules(context) {
  const looks = context.state.get("looks")?.looks || [];
  const request = context.state.get("style_dna")?.request || {};
  const ruleCheck = looks.map((look) => checkLookRules(look, request, looks));
  context.state.set("rule_check", ruleCheck);
  return undefined; // undefined = go ahead and run the critics
}

const criticPanel = new ParallelAgent({
  name: "CriticPanel",
  description: "Three specialist critics review the same looks at the same time.",
  subAgents: [
    makeCritic("ColorCritic", "color harmony and how the colors suit this person", "color_critique"),
    makeCritic("OccasionCritic", "whether each look fits the occasion, formality and season", "occasion_critique"),
    makeCritic("StyleFitCritic", "whether each look matches this person's Style DNA and request", "style_fit_critique"),
  ],
  beforeAgentCallback: checkHardRules,
});

// The Judge is a custom ADK agent with NO model: code merges the three
// critiques and applies the hard rules. On "pass" it escalates, which
// tells the LoopAgent to stop early.
class JudgeAgent extends BaseAgent {
  async *runAsyncImpl(ctx) {
    const state = ctx.session.state;
    const round = (state.rounds || 0) + 1;
    const say = (text, stateDelta, escalate) =>
      createEvent({
        invocationId: ctx.invocationId,
        author: this.name,
        branch: ctx.branch,
        content: { role: "model", parts: [{ text }] },
        actions: { stateDelta: { ...stateDelta, rounds: round }, escalate },
      });

    // If LookBuilder produced nothing (e.g. the model call failed), there
    // is nothing to judge -- stop the loop instead of retrying blindly.
    if (!state.looks?.looks?.length) {
      yield say(`Judge, round ${round}: stopped -- LookBuilder returned no looks (check the error above).`, {}, true);
      return;
    }

    const critiques = ["color_critique", "occasion_critique", "style_fit_critique"]
      .map((key) => state[key])
      .filter(Boolean);
    const ruleCheck = state.rule_check || [];

    const issues = critiques.flatMap((c) => c.issues || []);
    ruleCheck.forEach((check, lookIndex) => {
      if (check.passed) return;
      if (check.budget.overBy > 0) issues.push({ lookIndex, rule: "budget", problem: `$${check.budget.overBy} over budget`, fix: "Swap in a cheaper piece." });
      if (check.unknownProduct.length) issues.push({ lookIndex, rule: "unknownProduct", problem: `Unknown ids: ${check.unknownProduct.join(", ")}`, fix: "Use catalog ids only." });
      if (!check.category.ok) issues.push({ lookIndex, rule: "category", problem: check.category.reason, fix: "Add a dress, or a top plus a bottom." });
      if (check.avoid.length) issues.push({ lookIndex, rule: "avoid", problem: `Contains: ${check.avoid.join(", ")}`, fix: "Remove items the user wants to avoid." });
      if (check.duplicateOf !== -1) issues.push({ lookIndex, rule: "duplicate", problem: `Same as look ${check.duplicateOf + 1}`, fix: "Make each look different." });
    });

    const anyRuleFailed = ruleCheck.some((check) => !check.passed);
    const missingCritics = 3 - critiques.length;
    if (missingCritics > 0) {
      issues.push({ lookIndex: -1, rule: "critic", problem: `${missingCritics} critic(s) returned no review`, fix: "Retry." });
    }
    const allCriticsPass = critiques.length === 3 && critiques.every((c) => c.verdict === "pass");
    const verdict = allCriticsPass && !anyRuleFailed ? "pass" : "revise";
    const critique = { verdict, issues, round };

    const notes = [];
    if (anyRuleFailed) notes.push("a hard rule failed");
    if (missingCritics > 0) notes.push(`${missingCritics} critic(s) failed`);
    yield say(
      `Judge, round ${round}: ${verdict.toUpperCase()} (${issues.length} issue(s)${notes.length ? ", " + notes.join(", ") : ""}).`,
      { critique },
      verdict === "pass" // escalate = stop the LoopAgent
    );
  }
}

const judge = new JudgeAgent({
  name: "Judge",
  description: "Code-only judge: merges the critics and enforces the hard rules.",
});

// before-agent callback: each new message starts a fresh run, so clear
// the previous run's looks, critiques and round counter (they live in the
// session's state, which is kept between messages in the same session).
function startFreshRun(context) {
  ["looks", "critique", "rule_check", "color_critique", "occasion_critique", "style_fit_critique"].forEach((key) =>
    context.state.set(key, null)
  );
  context.state.set("rounds", 0);
  return undefined;
}

const buildCritiqueLoop = new LoopAgent({
  name: "BuildCritiqueLoop",
  description: "LookBuilder drafts, critics review, Judge decides. Up to 3 rounds.",
  subAgents: [lookBuilder, criticPanel, judge],
  maxIterations: MAX_ROUNDS,
  beforeAgentCallback: startFreshRun,
});

// ---------------------------------------------------------------------------
// 4. Presenter -- explains the final looks in a stylist's voice.
// ---------------------------------------------------------------------------
const presenter = new LlmAgent({
  name: "Presenter",
  model: MODEL,
  generateContentConfig: GENERATE_CONFIG,
  description: "Writes the final answer: each look with its pieces, total price and a stylist note.",
  instruction: (ctx) =>
    "You are Presenter, Fitted's stylist. Present the final looks to the user. For each look give the " +
    "title, the pieces (name and price from this catalog), the total, and a one-sentence stylist note.\n\n" +
    "Catalog:\n" + catalogText +
    "\n\nLooks:\n" + stateJson(ctx, "looks") +
    "\n\nJudge's last verdict:\n" + stateJson(ctx, "critique"),
  includeContents: "none",
});

// ---------------------------------------------------------------------------
// Root agent -- what `adk web` and `adk deploy` load.
// ---------------------------------------------------------------------------
export const rootAgent = new SequentialAgent({
  name: "FittedStylist",
  description: "Fitted's AI stylist: Style DNA -> plan -> build/critique loop -> presentation.",
  subAgents: [styleAnalyst, planner, buildCritiqueLoop, presenter],
});
