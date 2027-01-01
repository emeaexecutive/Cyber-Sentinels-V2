import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPilotContactHref, pilotProofScenarios } from "../lib/pilot-engagement.ts";

const mailbox = "mailto:founder@example.test";
for (const locale of ["en", "es"]) {
  test(`proof journey ${locale} retains all five ordered expectations`, () => {
    const scenarios = pilotProofScenarios[locale];
    assert.deepEqual(scenarios.map(s => s.id), ["allow", "review", "over-limit", "revoked", "replay"]);
    assert.deepEqual(scenarios.map(s => s.status), ["ALLOW", "REVIEW", "DENY", "DENY", "REPLAY"]);
    assert.ok(scenarios.every(s => s.title.length && s.evidence.length));
  });
  test(`contact intent ${locale} cannot inject a recipient or message header`, () => {
    const evil = "demo\r\nBcc: other@example.test";
    const general = buildPilotContactHref(mailbox, locale);
    assert.equal(buildPilotContactHref(mailbox, locale, evil), general);
    assert.equal(buildPilotContactHref(mailbox, locale, "constructor"), general);
    assert.notEqual(buildPilotContactHref(mailbox, locale, "demo"), general);
    const url = new URL(buildPilotContactHref(mailbox, locale, "pilot"));
    assert.equal(url.protocol, "mailto:");
    assert.equal(url.pathname, "founder@example.test");
    assert.deepEqual([...url.searchParams.keys()], ["subject", "body"]);
    assert.ok(url.searchParams.get("body").includes(locale === "es" ? "No incluyas credenciales" : "Please do not include credentials"));
  });
}
test("public enquiry stays email-only and cannot claim an acknowledgement from a query parameter", () => {
  const page = readFileSync(new URL("../app/enterprise-access/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const enterpriseFormEnabled = false/);
  assert.match(page, /enterpriseFormEnabled && query\.success/);
  assert.match(page, /enterpriseFormEnabled && query\.error/);
  assert.match(page, /mailto:emeaexecutive@icloud\.com/);
  assert.match(page, /pilotProofScenarios\[locale\]/);
  assert.match(page, /not results from a live execution/);
  assert.match(page, /Nothing is sent automatically/);
  assert.match(page, /\/enterprise\/pilot-checklist/);
  assert.match(page, /\/enterprise\/buyer-documentation/);
});
