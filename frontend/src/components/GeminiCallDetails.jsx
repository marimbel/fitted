/**
 * GeminiCallDetails.jsx
 *
 * A small "How Gemini was used" disclosure under a photo analysis or a
 * voice request. It shows the call the backend made (model, inputs,
 * prompt, response schema, time taken, where the result was saved in
 * Firestore) and the structured JSON Gemini returned.
 *
 * Uses the native <details>/<summary> element, so it opens and closes
 * with no React state at all.
 *
 * Props:
 *   call   - the `geminiCall` object the backend returns
 *   result - the structured result to show as JSON
 *   title  - summary text (default "How Gemini read this")
 */
export default function GeminiCallDetails({ call, result, title = "How Gemini read this" }) {
  if (!call) return null;

  return (
    <details className="gemini-call" onClick={(event) => event.stopPropagation()}>
      <summary>{title}</summary>
      <dl className="gemini-call-grid">
        <dt>API</dt>
        <dd>{call.api}</dd>
        <dt>Model</dt>
        <dd><code>{call.model}</code></dd>
        <dt>Sent</dt>
        <dd>
          {call.inputs.map((input, index) => (
            <div key={index}>
              <code>{input.type}</code>
              {input.sizeKb != null && ` · ${input.sizeKb} KB`}
              {input.text && <p className="gemini-call-prompt">"{input.text}"</p>}
            </div>
          ))}
        </dd>
        <dt>Response</dt>
        <dd><code>{call.responseMimeType}</code> matching <code>{call.responseSchema}</code></dd>
        <dt>Time</dt>
        <dd>{(call.durationMs / 1000).toFixed(1)} s</dd>
        {call.firestorePath && (
          <>
            <dt>Saved to</dt>
            <dd><code>{call.firestorePath}</code></dd>
          </>
        )}
      </dl>
      <p className="gemini-call-label">Returned JSON</p>
      <pre className="gemini-call-json">{JSON.stringify(result, null, 2)}</pre>
    </details>
  );
}
