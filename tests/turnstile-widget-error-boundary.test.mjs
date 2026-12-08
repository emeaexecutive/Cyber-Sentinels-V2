import assert from "node:assert/strict";
import test from "node:test";
import { createTurnstileOptions } from "../components/turnstile-field.tsx";

test("widget initialization keeps known public error codes and clears any prior token in both languages", () => {
  for (const locale of ["en", "es"]) for (const code of ["110100", "110110", "400020", "400070"]) {
    const events = [];
    const options = createTurnstileOptions({ siteKey: "synthetic-public-site-key", locale,
      onToken: value => events.push(["token", value]), onError: value => events.push(["error", value]) });
    options.callback("synthetic-previous-token");
    assert.equal(options["error-callback"](code), true);
    assert.deepEqual(events.at(-2), ["token", ""]);
    assert.match(events.at(-1)[1], new RegExp(`Cloudflare ${code}\\.`));
    assert.equal(events.at(-1)[1].includes("synthetic-previous-token"), false);
  }
});

test("unrecognized provider error text is never reflected into the UI", () => {
  let message;
  const options = createTurnstileOptions({ siteKey: "synthetic-public-site-key", onToken() {}, onError: value => { message = value; } });
  options["error-callback"]("untrusted-secret-like-detail-must-not-be-reflected");
  assert.equal(message, "Security check failed. Please refresh the page and try again.");
});

test("handled errors report only a six-digit code to the console", () => {
  const originalWarn = console.warn;
  const messages = [];
  console.warn = (...args) => messages.push(args);
  try {
    const options = createTurnstileOptions({ siteKey: "synthetic-public-site-key", onToken() {}, onError() {} });
    options["error-callback"]("110110");
    options["error-callback"](400020);
    options["error-callback"]("private-provider-detail");
    assert.deepEqual(messages.map(message => message[1]), [{ code: "110110" }, { code: "400020" }, { code: "unknown" }]);
    assert.equal(JSON.stringify(messages).includes("private-provider-detail"), false);
    assert.equal(JSON.stringify(messages).includes("synthetic-public-site-key"), false);
  } finally { console.warn = originalWarn; }
});
