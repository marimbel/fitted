/**
 * tests/verifyAuthToken.test.js
 *
 * Checks the one auth gate every protected route sits behind
 * (middleware/verifyAuthToken.js): requests with no token, or with a
 * token that merely CLAIMS to come from Google or Firebase, must be
 * turned away with a 401 and never reach the route.
 *
 * No network or real credentials are needed -- a forged token fails
 * verification before anything is fetched.
 */
import test from "node:test";
import assert from "node:assert/strict";

// The middleware reads these when it's imported, so set them first.
process.env.GCP_PROJECT_ID = process.env.GCP_PROJECT_ID || "fitted-test";
process.env.GOOGLE_OAUTH_CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID || "test-client-id";

const { verifyAuthToken, readTokenIssuer } = await import("../middleware/verifyAuthToken.js");

// Builds a JWT-shaped string with the given issuer and a made-up signature.
function forgedToken(issuer) {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ iss: issuer, sub: "attacker" })).toString("base64url");
  return `${header}.${payload}.not-a-real-signature`;
}

// Runs the middleware against a fake request and reports what it did.
function runMiddleware(authorizationHeader) {
  return new Promise((resolve) => {
    const req = { headers: authorizationHeader ? { authorization: authorizationHeader } : {} };
    const res = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body, nextCalled: false });
      },
    };
    verifyAuthToken(req, res, () => resolve({ nextCalled: true, user: req.user }));
  });
}

test("readTokenIssuer reads the iss claim, and returns '' for non-JWTs", () => {
  assert.equal(readTokenIssuer(forgedToken("https://accounts.google.com")), "https://accounts.google.com");
  assert.equal(readTokenIssuer("definitely not a jwt"), "");
});

test("a request with no Authorization header is rejected", async () => {
  const result = await runMiddleware(undefined);
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 401);
});

test("a forged token claiming to be a Firebase token is rejected", async () => {
  const result = await runMiddleware(`Bearer ${forgedToken("https://securetoken.google.com/fitted-test")}`);
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 401);
});

test("a forged token claiming to be a Google token is rejected", async () => {
  const result = await runMiddleware(`Bearer ${forgedToken("https://accounts.google.com")}`);
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 401);
});
