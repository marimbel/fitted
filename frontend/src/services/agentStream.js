/**
 * agentStream.js
 *
 * Calls POST /api/looks/generate-stream and reads its Server-Sent Events
 * as they arrive, so the Fitting Room can show each agent step live
 * (Memory, StyleAnalyst, Planner, LookBuilder, the critic panel, Judge,
 * Presenter). Resolves with the Orchestrator's final result.
 *
 * Uses fetch() + response.body.getReader() rather than EventSource,
 * because EventSource can't POST a body or send the Authorization header.
 */
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

export async function generateLooksLive({ idToken, photoAnalyses, styleRequest, onEvent }) {
  const response = await fetch(`${API_BASE}/api/looks/generate-stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ photoAnalyses, styleRequest }),
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `Look generation failed (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // Events are separated by a blank line; keep any partial event for the next chunk.
    const events = buffer.split("\n\n");
    buffer = events.pop();
    for (const raw of events) {
      const line = raw.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue; // keep-alive comment
      const event = JSON.parse(line.slice(6));
      if (event.type === "error") throw new Error(event.error);
      if (event.type === "result") result = event.result;
      onEvent?.(event);
    }
  }
  if (!result) throw new Error("The connection closed before the looks were ready.");
  return result;
}
