import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("canonical indicative packages preserve the approved proposal and disable new charging", async () => {
  const config = JSON.parse(await read("config/commercial-packages.json"));
  assert.equal(config.status, "PROPOSED_NOT_LIVE");
  assert.equal(config.currency, "EUR");
  assert.equal(config.liveChargingEnabled, false);
  for (const key of ["billDenials", "billRetries", "billAmbiguousOutcomes"]) assert.equal(config[key], false);
  assert.deepEqual(config.plans.map(p => [p.id, p.monthlyMicroEur, p.activeAgents, p.governedActions]), [
    ["developer", 99000000, 10, 10000],
    ["growth", 499000000, 50, 100000],
    ["business", 1999000000, 250, 1000000],
    ["enterprise", null, null, null]
  ]);
});
test("public pricing is bilingual and quote-only", async () => {
  const page = await read("app/pricing/page.tsx");
  assert.match(page, /commercialProposal\.plans\.map/);
  assert.match(page, /Indicative monthly subscription pricing/);
  assert.match(page, /Precios orientativos/);
  assert.match(page, /Request a quote/);
  assert.match(page, /Solicitar presupuesto/);
  assert.match(page, /\/enterprise-access\?intent=pilot/);
  assert.match(page, /No automatic charging/);
  assert.doesNotMatch(page, /create-checkout-session|annualMicroEur|overageRangesMicroEur|clearancePlans/);
  assert.match(await read("app/es/pricing/page.tsx"), /\.\.\/\.\.\/pricing\/page/);
});
test("legacy enquiry and clearance routes point to the canonical pricing; contact is unchanged", async () => {
  const [waitlist, clearances, enterprise] = await Promise.all(["app/pro-waitlist/page.tsx", "app/clearances/page.tsx", "app/enterprise-access/page.tsx"].map(read));
  for (const source of [waitlist, clearances, enterprise]) assert.match(source, /\/pricing/);
  assert.match(waitlist, /starter_waitlist/);
  assert.match(waitlist, /professional_waitlist/);
  assert.match(waitlist, /premium_waitlist/);
  assert.match(enterprise, /enterpriseFormEnabled = false/);
  assert.doesNotMatch(clearances, /clearancePlans/);
});
