/**
 * agentActivity.js
 *
 * Tells the agent-activity popups (AgentActivityToasts.jsx) which agent
 * is working right now. Any code can call these; the popups listen for
 * the "fitted:agent-activity" window event, so no props need threading.
 *
 *   const id = startAgent("VoiceParsing");          // popup appears
 *   finishAgent(id);                                 // "finished" ✓, fades out
 *   finishAgent(id, { ok: false });                  // "couldn't finish"
 *
 *   await withAgent("ShopScout", () => apiFetch(...), { doing: "searching for “disco dress”" });
 *
 * `doing` overrides the default sentence from data/agentInfo.js.
 */
let nextId = 1;

function emit(detail) {
  window.dispatchEvent(new CustomEvent("fitted:agent-activity", { detail }));
}

export function startAgent(agent, { doing } = {}) {
  const id = `a${nextId++}`;
  emit({ type: "start", id, agent, doing, at: Date.now() });
  return id;
}

export function finishAgent(id, { ok = true } = {}) {
  if (id) emit({ type: "finish", id, ok });
}

export async function withAgent(agent, run, options) {
  const id = startAgent(agent, options);
  try {
    const result = await run();
    // Services that return { success: false } instead of throwing still count as a failure.
    finishAgent(id, { ok: !(result && result.success === false) });
    return result;
  } catch (err) {
    finishAgent(id, { ok: false });
    throw err;
  }
}
