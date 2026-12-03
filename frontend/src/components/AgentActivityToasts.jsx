import { useEffect, useState } from "react";
import { AGENT_INFO } from "../data/agentInfo.js";

/**
 * AgentActivityToasts.jsx
 *
 * A small stack of popups in the corner that names each agent while it
 * works: "Agent VoiceParsing is transcribing your request", with the
 * agent's purpose underneath. Started and finished from anywhere with
 * services/agentActivity.js (a window event), so every feature can
 * report its agents without passing props around.
 *
 * A popup shows a spinner while the agent works, then "✓ Finished" (or
 * "Couldn't finish") and fades out a few seconds later. At most 4 show.
 * aria-live="polite" lets screen readers announce each agent.
 */
const MAX_VISIBLE = 4;
const KIND_LABEL = { helper: "Helper", agent: "Agent", code: "Code agent", model: "Model" };

export default function AgentActivityToasts() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    function onActivity(event) {
      const { type, id, agent, doing, ok } = event.detail;
      if (type === "start") {
        setToasts((current) => [...current, { id, agent, doing, status: "working" }].slice(-MAX_VISIBLE));
      } else {
        setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, status: ok ? "done" : "failed" } : toast)));
        // Leave the finished popup up briefly so people can read it.
        window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), ok ? 3500 : 6000);
      }
    }
    window.addEventListener("fitted:agent-activity", onActivity);
    return () => window.removeEventListener("fitted:agent-activity", onActivity);
  }, []);

  function dismiss(id) {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }

  return (
    <div className="agent-toasts" aria-live="polite">
      {toasts.map((toast) => {
        const info = AGENT_INFO[toast.agent] || { kind: "agent", doing: "working", purpose: "" };
        const name = info.label || toast.agent;
        return (
          <div key={toast.id} className={`agent-toast is-${toast.status}`} role="status">
            <div className="agent-toast-top">
              <span className="agent-toast-kind">{KIND_LABEL[info.kind] || "Agent"}</span>
              <span className="agent-toast-state">
                {toast.status === "working" && <span className="agent-toast-spinner" aria-hidden="true"></span>}
                {toast.status === "done" && "✓ Finished"}
                {toast.status === "failed" && "Couldn't finish"}
              </span>
              <button type="button" className="agent-toast-close" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
                ×
              </button>
            </div>
            <p className="agent-toast-line">
              <strong>{name}</strong> {toast.status === "working" ? `is ${toast.doing || info.doing}` : toast.status === "done" ? `finished ${toast.doing || info.doing}` : `stopped while ${toast.doing || info.doing}`}
            </p>
            {info.purpose && <p className="agent-toast-purpose">{info.purpose}</p>}
          </div>
        );
      })}
    </div>
  );
}
