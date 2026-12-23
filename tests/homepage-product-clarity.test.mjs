import { assertConciseWebsiteHome } from "./fixtures/concise-website-home.mjs";
import test from "node:test";
import assert from "node:assert/strict";


test("approved concise website homepage retains bounded decisions, agent links and evidence navigation", async () => {
  const { source } = await assertConciseWebsiteHome();
  assert.doesNotMatch(source,/Trust Narrative™|Trust Explanation™|Trust Confidence™|Trust Drift™|Trust Stability™|Trust Prediction™|Trust Recommendation™|Trust Advisor™|Trust Recovery™/);
});
