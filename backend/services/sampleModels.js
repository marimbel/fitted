/**
 * services/sampleModels.js
 *
 * The sample model photos guests can try clothes on without signing in
 * (backend/assets/models/*.jpg). Guests can't upload their own photo
 * to the guest try-on route: they pick one of these by id, and the
 * server reads the file itself.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MODELS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "models");

export const SAMPLE_MODELS = Array.from({ length: 7 }, (_, i) => ({
  id: `model-${i + 1}`,
  label: `Model ${i + 1}`,
  imageUrl: `/api/try-on/models/model-${i + 1}.jpg`,
}));

export function isSampleModel(id) {
  return SAMPLE_MODELS.some((model) => model.id === id);
}

export async function readSampleModelBase64(id) {
  if (!isSampleModel(id)) throw new Error("Pick one of the sample models.");
  const bytes = await fs.readFile(path.join(MODELS_DIR, `${id}.jpg`));
  return bytes.toString("base64");
}
