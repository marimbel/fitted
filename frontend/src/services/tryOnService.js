/**
 * tryOnService.js
 *
 * Isolates the "virtual try-on" operation behind a single function,
 * `requestTryOn`, so the rest of the app never calls the backend's
 * /api/try-on endpoint directly.
 *
 * This is REAL: one call to the backend, which calls Vertex AI's
 * Virtual Try-On model (backend/services/virtualTryOnService.js) and
 * returns one generated image of the uploaded photo wearing the
 * selected product. The model has no "angle" parameter -- it only
 * redresses whatever pose is already in the photo you give it -- so
 * this is intentionally a single front-on result, not a fake rotation.
 * The Fitting Room's "rotate" effect on the Stage (TryOnPanel.jsx) is
 * a CSS mouse-tilt on this one real image, not a second/third angle.
 *
 * NOTE: this is a real, billed Vertex AI call -- that's part of why
 * /api/try-on requires sign-in (routes/tryOn.js), same as generating
 * looks or running StyleScout.
 */
import { apiFetch } from "./apiClient.js";
import { withAgent } from "./agentActivity.js";

export async function requestTryOn({ idToken, photo, product }) {
  if (!photo) {
    throw new Error("A photo is required to try something on");
  }

  try {
    // Phone photos, and the full-size PNGs Vertex AI returns (which become
    // the next item's input when several pieces are layered), can be over
    // the server's request limit -- shrink to a JPEG of at most 1600px first.
    const personImage = await shrinkDataUrl(photo);
    const { imageBase64, mimeType } = await withAgent("Virtual Try-On", () =>
      apiFetch("/api/try-on", {
        idToken,
        method: "POST",
        body: JSON.stringify({
          personImageBase64: toBase64Body(personImage),
          productImageUrl: product.image,
        }),
      }),
      { doing: `drawing ${product.name} on your photo` }
    );
    return { success: true, imageDataUrl: `data:${mimeType};base64,${imageBase64}` };
  } catch (err) {
    // The Stage shows this error in place of the generated image
    // (e.g. Vertex AI's safety filter declined this specific photo).
    return { success: false, error: err.message };
  }
}

/**
 * Asks Gemini to IMAGINE a side or back view of the real front result
 * above -- not a real photo of the user from that angle, since no API
 * can derive one from a single front photo (see the file doc comment).
 * The caller (TryOnPanel.jsx) always labels whatever this returns
 * "AI-imagined."
 */
export async function requestImaginedAngle({ idToken, frontImageDataUrl, angle }) {
  if (!frontImageDataUrl) {
    throw new Error("A real try-on result is required before imagining another angle");
  }

  const smallFront = await shrinkDataUrl(frontImageDataUrl);
  try {
    const { imageBase64, mimeType } = await apiFetch("/api/try-on/imagine-angle", {
      idToken,
      method: "POST",
      body: JSON.stringify({
        frontImageBase64: toBase64Body(smallFront),
        mimeType: mimeTypeFromDataUrl(smallFront),
        angle,
      }),
    });
    return { success: true, imageDataUrl: `data:${mimeType};base64,${imageBase64}` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * PhotoUploader.jsx stores the photo as a full data URL
 * ("data:image/jpeg;base64,/9j/4AAQ..."), but the backend/Vertex AI
 * only wants the base64 payload itself -- this strips the data URL
 * prefix off.
 */
function toBase64Body(dataUrl) {
  const commaIndex = dataUrl.indexOf(",");
  return commaIndex === -1 ? dataUrl : dataUrl.slice(commaIndex + 1);
}

function mimeTypeFromDataUrl(dataUrl) {
  const match = /^data:([^;,]+)/.exec(dataUrl);
  return match ? match[1] : "image/png";
}

/**
 * Redraws an image data URL on a canvas at most `maxSide` pixels on its
 * longest side and re-encodes it as JPEG, so uploads stay small. Returns
 * the original if it can't be decoded (the server then decides).
 */
export function shrinkDataUrl(dataUrl, maxSide = 1600, quality = 0.9) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff"; // JPEG has no transparency
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    image.onerror = () => resolve(dataUrl);
    image.src = dataUrl;
  });
}
