/**
 * savedTryOnStore.js
 *
 * "Saved Looks": virtual try-on results the shopper chose to keep -- the
 * try-on image plus the pieces that were on it. Stored in the browser's
 * IndexedDB, not Firestore: a try-on image is ~0.5-1.5 MB, too big for a
 * Firestore document (1 MB limit) and for localStorage (~5 MB in total),
 * while IndexedDB holds hundreds of MB. It also works without signing
 * in, so guests trying on sample models can save looks too.
 *
 * Every function returns a Promise. A saved look looks like:
 *   { id, imageDataUrl, products: [{ id, name, category, price, image, link }],
 *     modelLabel, createdAt }
 */
const DB_NAME = "fitted";
const STORE = "tryOnLooks";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1);
    // First open (or a version bump): create the object store.
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Runs one operation in a transaction and resolves with its result.
async function withStore(mode, operation) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = operation(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listTryOnLooks() {
  const looks = (await withStore("readonly", (store) => store.getAll())) || [];
  return looks.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); // newest first
}

export async function saveTryOnLook({ imageDataUrl, products, modelLabel = null }) {
  const look = {
    id: `look-${Date.now()}`,
    imageDataUrl,
    products: products.map(({ id, name, category, price, image, link }) => ({ id, name, category, price, image, link: link || null })),
    modelLabel,
    createdAt: new Date().toISOString(),
  };
  await withStore("readwrite", (store) => store.put(look));
  window.dispatchEvent(new Event("fitted:saved-looks-changed"));
  return look;
}

export async function deleteTryOnLook(id) {
  await withStore("readwrite", (store) => store.delete(id));
  window.dispatchEvent(new Event("fitted:saved-looks-changed"));
}
