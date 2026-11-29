/**
 * Offline test of the ADK pipeline: a fake model stands in for Gemini,
 * so the real ADK runner, LoopAgent, ParallelAgent, callbacks, tools and
 * the code-only Judge all run without an API key.
 *
 * Scenario: round 1's looks go over budget -> the Judge says revise ->
 * round 2's looks fit -> the Judge passes and the loop stops early.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BaseLlm, LLMRegistry, InMemoryRunner } from "@google/adk";

const calls = [];
let failLookBuilder = false;

class FakeGemini extends BaseLlm {
  static supportedModels = [/^fake-gemini/];
  async *generateContentAsync(request) {
    const instruction = JSON.stringify(request.config?.systemInstruction ?? "");
    const agent = (instruction.match(/You are (StyleAnalyst|Planner|LookBuilder|ColorCritic|OccasionCritic|StyleFitCritic|Presenter)\b/) || [])[1] || "unknown";
    calls.push(agent);
    const reply = (obj) => ({ content: { role: "model", parts: [{ text: typeof obj === "string" ? obj : JSON.stringify(obj) }] } });

    if (agent === "StyleAnalyst") {
      yield reply({ summary: "Minimal, neutral.", palette: ["cream", "black"], silhouettes: ["relaxed"], keywords: ["minimal"], request: { occasion: "dinner", budget: 250, avoid: [] } });
    } else if (agent === "Planner") {
      // First call: ask for a tool. Second call (after the tool result): answer.
      const sawToolResult = JSON.stringify(request.contents).includes("functionResponse");
      if (!sawToolResult) {
        yield { content: { role: "model", parts: [{ functionCall: { name: "split_budget", args: { budget: 250, categories: ["Tops", "Bottoms"] } } }] } };
      } else {
        yield reply("Strategy: neutral basics. Shortlist: p01, p07, p08, p09.");
      }
    } else if (agent === "LookBuilder" && failLookBuilder) {
      throw new Error("404 model not found");
    } else if (agent === "LookBuilder") {
      const round = calls.filter((c) => c === "LookBuilder").length;
      // Round 1: overcoat look is $248 + $38 + $96 = $382, over the $250 budget.
      const looks = round === 1
        ? [{ title: "Coat", productIds: ["p03", "p01", "p07"], reasoning: "" }, { title: "B", productIds: ["p09", "p08"], reasoning: "" }, { title: "C", productIds: ["p06"], reasoning: "" }]
        : [{ title: "A", productIds: ["p01", "p07"], reasoning: "" }, { title: "B", productIds: ["p09", "p08"], reasoning: "" }, { title: "C", productIds: ["p06"], reasoning: "" }];
      yield reply({ looks });
    } else if (agent.endsWith("Critic")) {
      yield reply({ verdict: "pass", issues: [], summary: "Looks good." });
    } else if (agent === "Presenter") {
      yield reply("Here are your three looks.");
    } else {
      yield reply("?");
    }
  }
  async connect() { throw new Error("not used"); }
}
LLMRegistry.register(FakeGemini);
process.env.GEMINI_MODEL = "fake-gemini";

test("ADK pipeline: rule failure forces a second round, then the loop exits on pass", async () => {
  const { rootAgent } = await import("../fitted_stylist/agent.js");
  const runner = new InMemoryRunner({ agent: rootAgent, appName: "fitted" });
  const session = await runner.sessionService.createSession({ appName: "fitted", userId: "u1" });

  const authors = [];
  for await (const event of runner.runAsync({
    userId: "u1",
    sessionId: session.id,
    newMessage: { role: "user", parts: [{ text: "Dinner outfit under $250" }] },
  })) {
    authors.push(event.author);
  }

  const final = await runner.sessionService.getSession({ appName: "fitted", userId: "u1", sessionId: session.id });
  assert.equal(final.state.rounds, 2, "two build-critique rounds");
  assert.equal(final.state.critique.verdict, "pass");
  assert.ok(final.state.rule_check.every((c) => c.passed), "round 2 passes every hard rule");
  assert.equal(calls.filter((c) => c === "LookBuilder").length, 2);
  assert.equal(calls.filter((c) => c.endsWith("Critic")).length, 6, "3 critics x 2 rounds");
  assert.equal(calls.filter((c) => c === "Planner").length, 2, "Planner called a tool, then answered");
  assert.ok(authors.includes("Judge") && authors.includes("Presenter"));
  assert.ok(String(final.state.plan).includes("Shortlist"), "Planner answered after its tool call");
});

async function runOnce(runner, sessionId, text) {
  const texts = [];
  for await (const event of runner.runAsync({ userId: "u1", sessionId, newMessage: { role: "user", parts: [{ text }] } })) {
    if (event.author === "Judge") texts.push(event.content?.parts?.[0]?.text || "");
  }
  return texts;
}

test("a second message in the same session starts a fresh run (rounds reset)", async () => {
  const { rootAgent } = await import("../fitted_stylist/agent.js");
  const runner = new InMemoryRunner({ agent: rootAgent, appName: "fitted" });
  const session = await runner.sessionService.createSession({ appName: "fitted", userId: "u1" });
  await runOnce(runner, session.id, "first request");
  const judgeTexts = await runOnce(runner, session.id, "second request"); // fake LookBuilder now passes at once
  const final = await runner.sessionService.getSession({ appName: "fitted", userId: "u1", sessionId: session.id });
  assert.equal(final.state.rounds, 1);
  assert.match(judgeTexts[0], /round 1: PASS/);
});

test("if LookBuilder fails, the Judge stops the loop instead of retrying", async () => {
  const { rootAgent } = await import("../fitted_stylist/agent.js");
  const runner = new InMemoryRunner({ agent: rootAgent, appName: "fitted" });
  const session = await runner.sessionService.createSession({ appName: "fitted", userId: "u1" });
  failLookBuilder = true;
  let judgeTexts = [];
  try {
    judgeTexts = await runOnce(runner, session.id, "request");
  } catch {
    // Some ADK versions surface the model error by throwing; that also ends the run.
  } finally {
    failLookBuilder = false;
  }
  assert.ok(judgeTexts.length <= 1, "at most one Judge event, no endless retries");
  if (judgeTexts.length) assert.match(judgeTexts[0], /stopped/);
});
