import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { harness } from "./fixtures/sign-out-session.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("homepage tells the action-led story with concise sections and bounded collapsed governance details", async () => {
  const source = await read("app/page.tsx");
  const homepage = renderToStaticMarkup(await harness().load("app/page.tsx").default()).replace(/&#x27;|&apos;|&amp;apos;/g, "'");
  assert.ok((source.match(/<section/g) ?? []).length <= 3);
  assert.match(source, /<HomepageGovernanceDetails/);
  for (const removed of ["ComparisonCard", "LifecycleDiagram", "DecisionFlow", "ArchitectureBlock", "InteractiveTrustWalkthrough"]) assert.doesNotMatch(source, new RegExp(`<${removed}`));
  assert.doesNotMatch(source, /<Timeline/);
  for (const marker of ["Identity is not authority.", "The amount exceeds the agent", "Before the action:", "After the action:", "The decision is only the beginning.", "When something goes wrong, reconstruct what actually happened.", "Trust doesn't reset with each API call.", "Production promotion is pending."]) {
    assert.ok(homepage.includes(marker), `Missing bounded release narrative: ${marker}`);
  }
  for (const marker of ["Operational Trust Infrastructure", "Before an AI agent acts", "Core flow", "Trust is contextual to the action", "Decision, proof and Replay"]) {
    assert.match(homepage, new RegExp(marker));
  }
  assert.match(homepage, /Hosted qualification remains incomplete/);
  const governance = renderToStaticMarkup(harness().load("components/homepage-governance-details.tsx").HomepageGovernanceDetails({ locale: "en" }));
  assert.doesNotMatch(governance, /Staging qualified|foundation is qualified in Staging/);
});

test("visual storytelling primitives are reusable and SVG-free", async () => {
  const source = await read("components/enterprise-visuals.tsx");
  for (const component of ["LifecycleDiagram", "ComparisonCard", "Timeline", "TrustFlow", "DecisionFlow", "EvidenceCard", "ProviderCard", "ArchitectureBlock", "BuyerJourneyGrid"]) {
    assert.match(source, new RegExp(`export function ${component}`));
  }
  assert.doesNotMatch(source, /<svg|<path|<circle/);
});

test("public pages preserve one purpose and one primary CTA, with at most one summary support CTA", async () => {
  const pages = await Promise.all(["platform", "trust", "solutions", "enterprise"].map((page) => read(`app/${page}/page.tsx`)));
  for (const source of pages) {
    assert.equal((source.match(/primary=\{(?:\{|enterpriseCtas\.)/g) ?? []).length, 1);
    assert.ok((source.match(/secondary=\{(?:\{|enterpriseCtas\.)/g) ?? []).length <= 1);
  }
  assert.doesNotMatch(pages[0], /Healthcare|Insurance|Hiring Security|Financial Services/);
  assert.doesNotMatch(pages[3], /Trust Memory|Decision Replay|Provider Transparency|Platform Architecture/);
});

test("Trust Center is the detailed home for proof and transparency", async () => {
  const source = await read("app/trust/page.tsx");
  for (const concept of ["Replay", "Trust Memory", "Evidence Graph", "Provider Transparency", "Validation", "AI & Data Sovereignty", "Operational Trust Graph"]) {
    assert.match(source, new RegExp(concept));
  }
  assert.match(source, /Calibration incomplete - insufficient reviewed ground truth\./);
});

test("Solutions contains the eight approved workflow outcomes", async () => {
  const source = await read("app/solutions/page.tsx");
  for (const workflow of ["AI Operations", "Financial Services", "Insurance", "Healthcare", "Critical Infrastructure", "Vendor Access", "Privileged Operations", "Hiring"]) {
    assert.match(source, new RegExp(workflow));
  }
  for (const removed of ["Machine Identity Trust", "Executive Protection", "Live Session Trust", "Identity and Onboarding"]) {
    assert.doesNotMatch(source, new RegExp(removed));
  }
  assert.match(source, /Hiring is one workflow\./);
});

test("Sprint 11.3 documentation and walkthrough are present", async () => {
  await Promise.all([
    "docs/VISUAL_LANGUAGE.md",
    "docs/PRODUCT_STORY.md",
    "docs/OPERATIONAL_TRUST_GRAPH.md",
    "docs/ENTERPRISE_BUYER_JOURNEY.md",
    "docs/SPRINT_11_3_ACCEPTANCE.md",
    "docs/demos/ENTERPRISE_STORYTELLING_WALKTHROUGH.md",
  ].map(read));
});
