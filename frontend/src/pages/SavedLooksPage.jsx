import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listTryOnLooks, deleteTryOnLook } from "../services/savedTryOnStore.js";

/**
 * SavedLooksPage.jsx  (route: /saved-looks)
 *
 * The virtual try-on outfits the shopper saved from the Fitting Room's
 * Stage ("Save to Saved Looks"). Each card shows the try-on image and
 * the pieces in it, with:
 *   - Try these pieces again -- puts the pieces back in the try-on queue
 *   - Download               -- saves the image as a .jpg/.png
 *   - Delete
 *
 * The looks live in this browser's IndexedDB (services/savedTryOnStore.js).
 * The page reloads the list whenever a look is saved or deleted
 * (the "fitted:saved-looks-changed" event).
 *
 * Props: onSetSelectedProducts(products) - replaces the try-on queue
 */
export default function SavedLooksPage({ onSetSelectedProducts }) {
  const [looks, setLooks] = useState([]);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const navigate = useNavigate();

  useEffect(() => {
    function load() {
      listTryOnLooks()
        .then((list) => {
          setLooks(list);
          setStatus("ready");
        })
        .catch(() => setStatus("error"));
    }
    load();
    window.addEventListener("fitted:saved-looks-changed", load);
    return () => window.removeEventListener("fitted:saved-looks-changed", load);
  }, []);

  function tryAgain(look) {
    onSetSelectedProducts(look.products);
    navigate("/");
  }

  return (
    <div>
      <div className="fitting-room-heading">
        <h1>Saved Looks</h1>
        <p>Your virtual try-on outfits. Save one from the Stage after a try-on; it stays in this browser.</p>
      </div>

      {status === "loading" && <p className="style-request-status">Loading your saved looks…</p>}
      {status === "error" && <p className="style-request-error">This browser blocked local storage, so looks can't be saved here.</p>}

      {status === "ready" && looks.length === 0 && (
        <div className="saved-looks-empty">
          <p className="eyebrow">Nothing saved yet</p>
          <p className="saved-looks-empty-title">Your try-on outfits will appear here.</p>
          <p>Try something on in the Fitting Room, then press “Save to Saved Looks” under the Stage.</p>
          <button type="button" className="btn-fitted btn-dark btn-rounded" onClick={() => navigate("/")}>
            Go to the Fitting Room
          </button>
        </div>
      )}

      {looks.length > 0 && (
        <div className="saved-looks-grid">
          {looks.map((look) => (
            <article key={look.id} className="saved-look-card">
              <div className="saved-look-image">
                <img src={look.imageDataUrl} alt={`Try-on with ${look.products.map((p) => p.name).join(", ")}`} />
              </div>
              <div className="saved-look-body">
                <p className="saved-look-date">
                  {new Date(look.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  {look.modelLabel ? ` · on ${look.modelLabel}` : ""}
                </p>
                <ul className="saved-look-pieces">
                  {look.products.map((piece) => (
                    <li key={piece.id}>
                      <img src={piece.image} alt="" />
                      <span className="saved-look-piece-name">{piece.name}</span>
                      {piece.link ? (
                        <a href={piece.link} target="_blank" rel="noopener noreferrer">
                          Shop ↗
                        </a>
                      ) : (
                        <span className="saved-look-piece-price">{piece.price ? `$${piece.price}` : ""}</span>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="saved-look-actions">
                  <button type="button" className="btn-fitted btn-dark btn-sm btn-rounded" onClick={() => tryAgain(look)}>
                    Try these pieces again
                  </button>
                  <a className="btn-fitted btn-outline btn-sm btn-rounded" href={look.imageDataUrl} download={`fitted-${look.id}.jpg`}>
                    Download
                  </a>
                  <button type="button" className="saved-look-delete" onClick={() => deleteTryOnLook(look.id)}>
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
