import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { harness } from "./fixtures/sign-out-session.mjs";

const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

test("homepage presents an action-led decision story with simple outcomes", async () => {
  const homepage = renderToStaticMarkup(await harness().load("app/page.tsx").default());
  assert.match(homepage, /Before an AI agent acts, prove it has the authority to do so\./);
  assert.match(homepage, /ALLOW · REVIEW · DENY/);
  assert.match(homepage, /01 IDENTITY/);
  assert.match(homepage, /Trusted to do what\?/);
  assert.match(homepage, /DECIDE/);
  assert.match(homepage, /PROVE/);
  assert.match(homepage, /REPLAY/);
  assert.doesNotMatch(source, /Trust Narrative™|Trust Explanation™|Trust Confidence™|Trust Drift™|Trust Stability™|Trust Prediction™|Trust Recommendation™|Trust Advisor™|Trust Recovery™/);
});
