/**
 * agents/orchestrator.js
 *
 * The Orchestrator: coordinates Fitted's styling agents for one request.
 *
 *   Orchestrator
 *     ├─ Memory (recall)        code      what earlier runs taught us (agents/memory.js)
 *     ├─ StyleAnalyst           Gemini    Style DNA from photos, refining the remembered one
 *     ├─ Planner                Gemini    picks a strategy + tool calls; code runs the tools (agents/tools.js)
 *     ├─ loop, max 3 rounds:
 *     │    ├─ LookBuilder       Gemini    3 looks from the Planner's shortlist, strategy and lessons
 *     │    ├─ rule check        code      budget, catalog ids, completeness, avoid list, duplicates
 *     │    ├─ CriticPanel       Gemini x3 ColorCritic, OccasionCritic, StyleFitCritic -- in parallel
 *     │    └─ Judge             code      merges the panel; hard rules always win (applyRuleOverride)
 *     ├─ Presenter              Gemini    a stylist's note per final look
 *     └─ Memory (save)          code      Style DNA + lessons for next time
 *
 * Design rules, the same everywhere in the pipeline:
 *   - The model judges taste; code decides facts. Budget math and catalog
 *     validity are checked by lookRules.js, and the Judge can never pass a
 *     look that broke a hard rule, whatever the critics say.
 *   - Tools are chosen by the model but executed by code (function-calling
 *     style: tool name + JSON arguments), so they're testable and safe.
 *   - Optional steps degrade gracefully: if the Planner, Presenter or memory
 *     fails, the run continues (full catalog / no notes / empty memory) and
 *     the failure is recorded in the trace.
 *   - Every step is recorded in `steps` and streamed through `onEvent`, which
 *     POST /api/looks/generate-stream sends to the app as live progress.
 *
 * Google's ADK is a Python framework and this backend is Node/Express, so
 * this file implements the same architecture directly on the Gemini API:
 * runOrchestrator() plays ADK's top-level SequentialAgent, the critique
 * loop its LoopAgent, the critic panel a ParallelAgent, the rule check a
 * before-agent callback and applyRuleOverride an after-agent callback.
 *
 * StyleScout (styleScout.js) and Find Similar Styles (similarStyles.js)
 * are separate agents with their own endpoints.
 */
import { checkLookRules } from "./lookRules.js";
import { styleDnaSchema, lookSetSchema, critiqueSchema, planSchema, presenterSchema } from "./schemas.js";
import { generateStructured } from "../services/geminiService.js";
import { PRODUCTS } from "../data/products.js";
import { db } from "../config/firestore.js";
import { TOOL_DESCRIPTIONS, executeToolCalls, shortlistFromToolResults } from "./tools.js";
import { loadMemory, updateMemory, saveMemory } from "./memory.js";

const MAX_ITERATIONS = 3;

// ---- Agent 1: StyleAnalyst ----
async function runStyleAnalyst(photoAnalyses, generate = generateStructured, uid = "server", previousDna = null) {
  // Memory: if this person has used Fitted before, refine their previous
  // Style DNA with the new photos instead of starting from scratch.
  const memoryNote = previousDna
    ? "\n\nTheir previous Style DNA (keep stable traits, update what the new photos change):\n" +
      JSON.stringify(previousDna, null, 2)
    : "";
  const prompt =
    "You are StyleAnalyst. Summarize this person's personal style as a " +
    "'Style DNA' profile, based on these photo analyses:\n\n" +
    JSON.stringify(photoAnalyses, null, 2) +
    memoryNote;

  return generate([{ text: prompt }], styleDnaSchema, { label: "StyleAnalyst", uid });
}

// ---- Agent 2 (loop step): LookBuilder ----
// ---- Agent 2: Planner -- decides the strategy and which tools to call ----
async function runPlanner({ styleDna, styleRequest, memory }, generate = generateStructured, uid = "server") {
  const prompt =
    "You are Planner, the strategist for a team of fashion agents. Decide how to approach this request " +
    "and which tools to call first (each call: tool name, args as a JSON object string, and why). " +
    "Usually: one searchCatalog call per category a good look needs (with maxPrice from the budget), " +
    "splitBudget when there is a budget, and recallMemory if this person has history (" +
    (memory?.runs || 0) + " previous runs).\n\nTools:\n" + JSON.stringify(TOOL_DESCRIPTIONS, null, 2) +
    "\n\nStyle DNA:\n" + JSON.stringify(styleDna, null, 2) +
    "\n\nStyle request:\n" + JSON.stringify(styleRequest, null, 2);
  return generate([{ text: prompt }], planSchema, { label: "Planner", uid });
}

// ---- Agent 3 (loop step): LookBuilder ----
async function runLookBuilder(
  { styleDna, styleRequest, previousCritique, plan = null, shortlist = null, lessons = [] },
  generate = generateStructured,
  uid = "server"
) {
  const revisionNote = previousCritique
    ? `\n\nYour previous attempt was reviewed and needs revision. Fix every ` +
      `issue below, using the suggested fix where given:\n` +
      JSON.stringify(previousCritique.issues, null, 2)
    : "";

  // The Planner's tool results narrow the catalog to a shortlist; fall
  // back to the full catalog if the tools found nothing useful.
  const catalog = shortlist && shortlist.length >= 3 ? shortlist : PRODUCTS;
  const planNote = plan ? `\n\nPlanner's strategy: ${plan.strategy}` + (plan.budgetCaps ? `\nPrice caps per category: ${JSON.stringify(plan.budgetCaps)}` : "") : "";
  const lessonNote = lessons.length ? `\n\nLessons from this person's previous looks:\n- ${lessons.join("\n- ")}` : "";
  const prompt =
    "You are LookBuilder. Propose 3 complete outfit looks for this person " +
    "using ONLY product ids from this catalog (never invent an id):\n" +
    JSON.stringify(catalog, null, 2) +
    planNote +
    lessonNote +
    "\n\nStyle DNA:\n" +
    JSON.stringify(styleDna, null, 2) +
    "\n\nStyle request:\n" +
    JSON.stringify(styleRequest, null, 2) +
    revisionNote;

  const result = await generate([{ text: prompt }], lookSetSchema, { label: "LookBuilder", uid });
  return result.looks;
}

// ---- Agent 4 (loop step): LookCritic -- three specialists in parallel ----
// Each specialist reviews the same looks from one angle, at the same
// time (Promise.all), and returns the usual critique shape. The Judge
// below merges them. `ruleCheck` facts are shared with all of them.
export const SPECIALISTS = [
  {
    name: "ColorCritic",
    focus: "color harmony and palette: do the colors in each look work together and suit the Style DNA's palette? Use rule 'color'.",
  },
  {
    name: "OccasionCritic",
    focus: "occasion, formality and weather: is each look right for the stated occasion, formality level and weather? Use rules 'occasion', 'formality' or 'weather'.",
  },
  {
    name: "StyleFitCritic",
    focus: "personal style: does each look feel like this person (their Style DNA), not a generic outfit? Use rule 'styleFit'.",
  },
];

async function runSpecialistCritic(specialist, { styleDna, styleRequest, looks, ruleChecks }, generate, uid) {
  const prompt =
    `You are ${specialist.name}, one of three specialist critics. Judge ONLY ${specialist.focus} ` +
    "`ruleCheck` holds deterministic code checks (budget math, catalog validity, completeness, avoid words, " +
    "duplicates) -- trust it; don't re-check arithmetic. Return 'pass' if the looks are good from your angle, " +
    "otherwise 'revise' with one issue per problem naming a concrete fix (which product id to swap).\n\n" +
    "Style DNA:\n" + JSON.stringify(styleDna, null, 2) +
    "\n\nStyle request:\n" + JSON.stringify(styleRequest, null, 2) +
    "\n\nLooks:\n" + JSON.stringify(looks, null, 2) +
    "\n\nruleCheck (per look, same order):\n" + JSON.stringify(ruleChecks, null, 2);
  const critique = await generate([{ text: prompt }], critiqueSchema, { label: specialist.name, uid });
  return { critic: specialist.name, ...critique };
}

// ---- Judge: merge the specialists (pure code, unit-tested) ----
// Pass only if every specialist passed; issues are combined, with exact
// duplicates (same look, rule and problem) kept once.
export function judgeCritiques(critiques) {
  const issues = [];
  const seen = new Set();
  critiques.forEach((c) =>
    (c.issues || []).forEach((issue) => {
      const key = `${issue.lookIndex}|${issue.rule}|${String(issue.problem).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        issues.push({ ...issue, critic: c.critic });
      }
    })
  );
  const verdict = critiques.every((c) => c.verdict === "pass") ? "pass" : "revise";
  return {
    verdict,
    issues,
    panel: critiques.map((c) => ({ critic: c.critic, verdict: c.verdict, issueCount: (c.issues || []).length })),
  };
}

// ---- Agent 5: Presenter -- a stylist's note for each final look ----
async function runPresenter({ styleDna, styleRequest, looks }, generate, uid) {
  const prompt =
    "You are Presenter, Fitted's stylist. For each look, write one warm, specific sentence (max 30 words) " +
    "telling this person why it works for them and how to wear it. Refer to pieces by name, not id.\n\n" +
    "Catalog:\n" + JSON.stringify(PRODUCTS.map(({ id, name }) => ({ id, name }))) +
    "\n\nStyle DNA:\n" + JSON.stringify(styleDna) +
    "\n\nRequest:\n" + JSON.stringify(styleRequest) +
    "\n\nLooks:\n" + JSON.stringify(looks);
  return generate([{ text: prompt }], presenterSchema, { label: "Presenter", uid });
}

// ---- afterAgentCallback: code has the final say, not the model ----
// Exported so tests can exercise the override logic directly, without
// needing a real (or mocked) Gemini call.
export function applyRuleOverride(critique, ruleChecks) {
  const anyRuleFailed = ruleChecks.some((check) => !check.passed);
  if (!anyRuleFailed) {
    return { ...critique, verdict: critique.verdict, escalate: critique.verdict === "pass" };
  }

  // At least one hard rule failed — the model is never allowed to pass
  // this set. Make sure every rule failure is represented in `issues`
  // even if the model's own critique missed it.
  const issues = [...critique.issues];
  ruleChecks.forEach((check, lookIndex) => {
    if (check.unknownProduct.length > 0 && !issues.some((i) => i.lookIndex === lookIndex && i.rule === "unknownProduct")) {
      issues.push({ lookIndex, rule: "unknownProduct", problem: `Unknown product id(s): ${check.unknownProduct.join(", ")}`, fix: "Use only product ids from the provided catalog." });
    }
    if (check.budget.overBy > 0 && !issues.some((i) => i.lookIndex === lookIndex && i.rule === "budget")) {
      issues.push({ lookIndex, rule: "budget", problem: `Total $${check.budget.total} is $${check.budget.overBy} over the $${check.budget.limit} budget.`, fix: "Swap a cheaper item in to close the gap." });
    }
    if (!check.category.ok && !issues.some((i) => i.lookIndex === lookIndex && i.rule === "category")) {
      issues.push({ lookIndex, rule: "category", problem: check.category.reason, fix: "Add a dress, or pair a top with a bottom." });
    }
    if (check.avoid.length > 0 && !issues.some((i) => i.lookIndex === lookIndex && i.rule === "avoid")) {
      issues.push({ lookIndex, rule: "avoid", problem: `Includes items to avoid: ${check.avoid.join(", ")}`, fix: "Replace those items." });
    }
    if (check.duplicateOf !== -1 && !issues.some((i) => i.lookIndex === lookIndex && i.rule === "duplicate")) {
      issues.push({ lookIndex, rule: "duplicate", problem: `Identical to look ${check.duplicateOf}.`, fix: "Make this look distinct." });
    }
  });

  return { ...critique, verdict: "revise", issues, escalate: false };
}

/**
 * The Orchestrator's entry point — the single function routes/looks.js
 * calls. Nothing else in the app should talk to Gemini or the rule
 * checker directly; this is the one place that coordinates all of
 * Fitted's agents.
 *
 * `deps` is only for tests: routes/looks.js never passes it, so in the
 * real app `generate` is always the real generateStructured() (a live
 * Gemini call) and `firestore` is always the real `db`. The automated
 * orchestrator test (tests/orchestrator.test.js) passes fakes for both,
 * so the whole Orchestrator flow — StyleAnalyst, then
 * loop(LookBuilder <-> LookCritic), including the 3-iteration bound
 * and the rule-override escalation — runs deterministically with no
 * network calls and no credentials.
 */
// Fields the browser keeps for display only. They must never reach a
// prompt: previewBase64 alone can be megabytes of image text, which made
// StyleAnalyst slow and expensive for photos imported from Google Photos.
const DISPLAY_ONLY_FIELDS = ["previewBase64", "imageBase64", "mimeType", "geminiCall"];

export function stripDisplayFields(item) {
  if (!item || typeof item !== "object") return item;
  const copy = { ...item };
  DISPLAY_ONLY_FIELDS.forEach((field) => delete copy[field]);
  return copy;
}

export async function runOrchestrator(
  { uid, photoAnalyses: rawPhotoAnalyses, styleRequest: rawStyleRequest },
  { generate = generateStructured, firestore = db, onEvent = () => {}, now = () => Date.now() } = {}
) {
  const photoAnalyses = (rawPhotoAnalyses || []).map(stripDisplayFields);
  const styleRequest = stripDisplayFields(rawStyleRequest);
  // Every step is recorded in `steps` (and streamed through onEvent, which
  // POST /api/looks/generate-stream turns into live progress in the app).
  const steps = [];
  async function step(agent, action, fn) {
    onEvent({ type: "step-start", agent, action });
    const startedAt = now();
    try {
      const { result, detail } = await fn();
      const entry = { agent, action, detail, ms: now() - startedAt, status: "ok" };
      steps.push(entry);
      onEvent({ type: "step", ...entry });
      return result;
    } catch (err) {
      const entry = { agent, action, detail: err.message, ms: now() - startedAt, status: "error" };
      steps.push(entry);
      onEvent({ type: "step", ...entry });
      throw err;
    }
  }

  // Step 0: Memory -- what earlier runs taught us about this person.
  const memory = await step("Memory", "Recall this person's history", async () => {
    const m = await loadMemory(firestore, uid);
    return {
      result: m,
      detail: m.runs ? [`${m.runs} previous run(s)`, ...(m.lessons || [])] : ["First run -- no history yet"],
    };
  });

  // Step 1: StyleAnalyst (once), refining any remembered Style DNA.
  const styleDna = await step("StyleAnalyst", "Build the Style DNA", async () => {
    const dna = await runStyleAnalyst(photoAnalyses, generate, uid, memory.styleDna || null);
    return { result: dna, detail: [dna.summary || "Style DNA ready"] };
  });

  // Step 2: Planner chooses tools; code executes them.
  const plan = await step("Planner", "Choose a strategy and tools", async () => {
    let raw;
    try {
      raw = await runPlanner({ styleDna, styleRequest, memory }, generate, uid);
    } catch (err) {
      // Planning is an optimization: if it fails, build from the full catalog.
      return { result: null, detail: [`Planner unavailable (${err.message}); using the full catalog`] };
    }
    const toolResults = executeToolCalls(raw?.toolCalls, { memory });
    const shortlist = shortlistFromToolResults(toolResults);
    const budgetCaps = toolResults.find((r) => r.tool === "splitBudget" && r.output)?.output || null;
    return {
      result: { ...raw, toolResults, shortlist, budgetCaps },
      detail: [
        raw?.strategy || "",
        ...toolResults.map((r) =>
          r.error
            ? `${r.tool}: error -- ${r.error}`
            : `${r.tool}(${JSON.stringify(r.args)}) -> ${Array.isArray(r.output) ? `${r.output.length} products` : JSON.stringify(r.output)}`
        ),
      ].filter(Boolean),
    };
  });

  // Step 3: loop(LookBuilder -> rule check -> specialist critics -> Judge), bounded.
  const agentTrace = [];
  let looks = [];
  let critique = null;

  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    looks = await step("LookBuilder", `Draft looks (round ${iteration})`, async () => {
      const drafted = await runLookBuilder(
        { styleDna, styleRequest, previousCritique: critique, plan, shortlist: plan?.shortlist, lessons: memory.lessons || [] },
        generate,
        uid
      );
      return { result: drafted, detail: drafted.map((l, i) => `Look ${i + 1}: ${(l.productIds || []).join(", ")}`) };
    });

    // beforeAgentCallback: deterministic rule checks (shared "ruleCheck" state).
    const ruleChecks = looks.map((look) => checkLookRules(look, styleRequest, looks));

    const panel = await step("CriticPanel", `Three critics review in parallel (round ${iteration})`, async () => {
      const critiques = await Promise.all(
        SPECIALISTS.map((s) => runSpecialistCritic(s, { styleDna, styleRequest, looks, ruleChecks }, generate, uid))
      );
      return { result: critiques, detail: critiques.map((c) => `${c.critic}: ${c.verdict} (${(c.issues || []).length} issues)`) };
    });

    critique = await step("Judge", `Merge verdicts + hard rules (round ${iteration})`, async () => {
      const merged = applyRuleOverride(judgeCritiques(panel), ruleChecks);
      const failed = ruleChecks.filter((c) => !c.passed).length;
      return {
        result: merged,
        detail: [`Verdict: ${merged.verdict}`, `${merged.issues.length} issue(s)`, failed ? `${failed} look(s) failed a hard rule` : "All hard rules passed"],
      };
    });

    agentTrace.push({ iteration, looks, ruleChecks, critique });
    if (critique.verdict === "pass") break;
  }

  // Step 4: Presenter -- stylist notes (optional polish: failures don't sink the run).
  const notes = await step("Presenter", "Write the stylist's notes", async () => {
    try {
      const out = await runPresenter({ styleDna, styleRequest, looks }, generate, uid);
      return { result: out.notes || [], detail: [`${(out.notes || []).length} note(s)`] };
    } catch (err) {
      return { result: [], detail: [`Skipped (${err.message})`] };
    }
  });
  looks = looks.map((look, i) => ({ ...look, stylistNote: notes.find((n) => n.lookIndex === i)?.note || null }));

  // Step 5: Memory -- remember the Style DNA and what the critics flagged.
  await step("Memory", "Save what this run learned", async () => {
    const updated = updateMemory(memory, { styleDna, rounds: agentTrace });
    const saved = await saveMemory(firestore, uid, updated);
    return { result: updated, detail: saved ? updated.lessons.length ? updated.lessons : ["No new lessons"] : ["Memory not saved (storage unavailable)"] };
  });

  const result = {
    styleDna,
    looks,
    critique: { ...critique, iterations: agentTrace.length },
    plan: plan ? { goal: plan.goal, strategy: plan.strategy, toolResults: plan.toolResults } : null,
    agentTrace,
    steps,
  };

  const docRef = await firestore.collection(`users/${uid}/lookSets`).add({
    ...result,
    styleRequest,
    createdAt: new Date().toISOString(),
  });

  const final = { id: docRef.id, ...result };
  onEvent({ type: "result", result: final });
  return final;
}
