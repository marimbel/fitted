/**
 * AgentTracePanel.jsx
 *
 * Shows the agents at work: one row per Orchestrator step, filled in live
 * while looks are generated (events from services/agentStream.js), and
 * kept afterwards as "How these looks were made".
 *
 * Props:
 *   steps   - completed steps: { agent, action, detail, ms, status }
 *   current - the step that's running now ({ agent, action }) or null
 *   live    - true while generating (opens the panel)
 */
const AGENT_ROLE = {
  Memory: "remembers you",
  StyleAnalyst: "reads your style",
  Planner: "plans + calls tools",
  LookBuilder: "builds looks",
  CriticPanel: "3 critics in parallel",
  Judge: "merges verdicts, enforces rules",
  Presenter: "writes stylist notes",
};

export default function AgentTracePanel({ steps, current, live }) {
  if (!steps.length && !current) return null;
  return (
    <details className="agent-trace" open={live}>
      <summary>{live ? "Agents at work…" : `How these looks were made (${steps.length} steps)`}</summary>
      <ol className="agent-trace-list">
        {steps.map((step, i) => (
          <li key={i} className={`agent-trace-step is-${step.status}`}>
            <div className="agent-trace-head">
              <strong>{step.agent}</strong>
              <span className="agent-trace-role">{AGENT_ROLE[step.agent] || ""}</span>
              <span className="agent-trace-ms">{(step.ms / 1000).toFixed(1)}s</span>
            </div>
            <div className="agent-trace-action">{step.action}</div>
            <ul>
              {[].concat(step.detail || []).slice(0, 6).map((d, j) => (
                <li key={j}>{d}</li>
              ))}
            </ul>
          </li>
        ))}
        {current && (
          <li className="agent-trace-step is-running">
            <div className="agent-trace-head">
              <strong>{current.agent}</strong>
              <span className="agent-trace-role">{AGENT_ROLE[current.agent] || ""}</span>
            </div>
            <div className="agent-trace-action">{current.action}…</div>
          </li>
        )}
      </ol>
    </details>
  );
}
