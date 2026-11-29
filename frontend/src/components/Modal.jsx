/**
 * Modal.jsx
 *
 * A small, generic "popup nested in the page" component -- the exact
 * same backdrop + panel + close-button pattern GoogleSignInButton.jsx
 * already used for its sign-in popup, pulled out into its own reusable
 * component now that two more features need the same thing (see
 * AddStylesModal.jsx and LookBuilderModal.jsx).
 *
 * This is a real DOM element, not a browser `window.open()` popup --
 * it stays on the same page, inside the same React tree, which is
 * exactly what makes `onClose` / passing live app state in as children
 * possible at all.
 *
 * Props:
 *   isOpen   - boolean
 *   onClose  - () => void
 *   title    - string shown at the top of the panel
 *   size     - "md" (default, matches the sign-in popup's width) or
 *              "lg" (wider, for content-heavier popups like a product
 *              search or a photo-comparison quiz)
 *   children - the popup's content
 */
export default function Modal({ isOpen, onClose, title, size = "md", children }) {
  return (
    <div
      className={`fitted-modal-backdrop${isOpen ? " is-open" : ""}`}
      onClick={onClose}
      aria-hidden={!isOpen}
    >
      <div
        className={`fitted-modal fitted-modal-${size}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <button type="button" className="fitted-modal-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        {title && <p className="fitted-modal-title">{title}</p>}
        {children}
      </div>
    </div>
  );
}
