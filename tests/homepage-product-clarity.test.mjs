import { assertApprovedHomepage } from "./fixtures/approved-homepage-contract.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

test("homepage presents an action-led decision story with simple outcomes", () => {
  assert.match(source, /Before an AI agent acts, prove it has the authority to do so\./);
  assert.match(source, /ALLOW · REVIEW · DENY/);
  assertApprovedHomepage(source);
  assert.doesNotMatch(source, /Trust Narrative™|Trust Explanation™|Trust Confidence™|Trust Drift™|Trust Stability™|Trust Prediction™|Trust Recommendation™|Trust Advisor™|Trust Recovery™/);
});
