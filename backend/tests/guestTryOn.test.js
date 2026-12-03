import { test } from "node:test";
import assert from "node:assert/strict";
import { assertPublicHttpsUrl } from "../utils/fetchImage.js";
import { SAMPLE_MODELS, isSampleModel, readSampleModelBase64 } from "../services/sampleModels.js";

const lookupTo = (address) => async () => [{ address }];

test("assertPublicHttpsUrl accepts a public https image host", async () => {
  const url = await assertPublicHttpsUrl("https://cdn.shopify.com/a.jpg", lookupTo("23.227.38.65"));
  assert.equal(url.hostname, "cdn.shopify.com");
});

test("assertPublicHttpsUrl refuses http, private and metadata addresses", async () => {
  await assert.rejects(() => assertPublicHttpsUrl("http://example.com/a.jpg", lookupTo("93.184.216.34")));
  await assert.rejects(() => assertPublicHttpsUrl("https://evil.test/a.jpg", lookupTo("10.0.0.5")));
  await assert.rejects(() => assertPublicHttpsUrl("https://evil.test/a.jpg", lookupTo("169.254.169.254")));
  await assert.rejects(() => assertPublicHttpsUrl("https://evil.test/a.jpg", lookupTo("127.0.0.1")));
  await assert.rejects(() => assertPublicHttpsUrl("https://metadata.google.internal/x", lookupTo("169.254.169.254")));
  await assert.rejects(() => assertPublicHttpsUrl("not a url", lookupTo("1.1.1.1")));
});

test("sample models: only known ids, and every file exists", async () => {
  assert.equal(SAMPLE_MODELS.length, 7);
  assert.equal(isSampleModel("model-1"), true);
  assert.equal(isSampleModel("../../app.js"), false);
  await assert.rejects(() => readSampleModelBase64("../secrets"));
  for (const model of SAMPLE_MODELS) {
    const base64 = await readSampleModelBase64(model.id);
    assert.ok(base64.length > 1000);
  }
});

import { friendlyAngleError } from "../services/imaginedAngleService.js";
test("imagined-angle quota errors become a short message", () => {
  assert.match(friendlyAngleError(new Error("[429 Too Many Requests] You exceeded your current quota")), /out of quota/);
  assert.equal(friendlyAngleError(new Error("Unknown angle")), "Unknown angle");
});
