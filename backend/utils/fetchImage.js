/**
 * utils/fetchImage.js
 *
 * Fetches an external image URL and returns its raw bytes as base64.
 * Shared by services/embeddingsService.js (StyleScout's catalog
 * embeddings) and routes/tryOn.js (Virtual Try-On) -- both need to
 * turn a product's `image` URL into base64 bytes before sending it to
 * a Vertex AI predict endpoint, which takes image bytes directly, not
 * a URL.
 */
import axios from "axios";

export async function fetchImageAsBase64(imageUrl) {
  const response = await axios.get(imageUrl, { responseType: "arraybuffer" });
  return Buffer.from(response.data).toString("base64");
}

/**
 * A stricter fetch for routes that guests (not signed in) can call,
 * e.g. POST /api/try-on/guest. Because anyone can send any URL there,
 * it refuses anything that could reach inside Google Cloud instead of a
 * public image (a "server-side request forgery"):
 *   - only https:// URLs
 *   - no hosts that resolve to private, loopback or link-local
 *     addresses (this includes the Cloud Run metadata server)
 *   - must come back as an image, at most 8 MB, within 10 seconds
 */
import dns from "node:dns/promises";
import net from "node:net";

function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const [a, b] = address.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const lower = address.toLowerCase();
  return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80") || lower.startsWith("::ffff:");
}

export async function assertPublicHttpsUrl(imageUrl, lookup = dns.lookup) {
  let url;
  try {
    url = new URL(imageUrl);
  } catch {
    throw new Error("That product image link isn't valid.");
  }
  if (url.protocol !== "https:") throw new Error("Product images must be https links.");
  if (url.hostname === "metadata.google.internal") throw new Error("That product image link isn't allowed.");
  const addresses = await lookup(url.hostname, { all: true });
  if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new Error("That product image link isn't allowed.");
  }
  return url;
}

export async function fetchPublicImageAsBase64(imageUrl) {
  await assertPublicHttpsUrl(imageUrl);
  const response = await axios.get(imageUrl, {
    responseType: "arraybuffer",
    timeout: 10000,
    maxContentLength: 8 * 1024 * 1024,
    maxRedirects: 0, // a redirect could point somewhere private
  });
  if (!String(response.headers["content-type"] || "").startsWith("image/")) {
    throw new Error("That product link didn't return an image.");
  }
  return Buffer.from(response.data).toString("base64");
}
