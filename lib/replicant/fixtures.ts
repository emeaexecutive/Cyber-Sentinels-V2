import { generateKeyPairSync } from "node:crypto";
import { signAuthorityReceipt } from "../trust-receipts/authority-signature.ts";
import { hashCanonical } from "../../src/lib/trust-core/hash.ts";
import { evidenceContent, reconstructDecision, simulateHistoricalPolicy, type InvestigationContext } from "./engine.ts";
import type { EvidenceRecord, InvestigationBundle } from "./types.ts";

export const scenarioNames = ["authorized", "revoked", "expired", "invalid-lineage", "missing-evidence", "review", "multi-agent"] as const;
export type ScenarioName = typeof scenarioNames[number];
/** Synthetic keys and records are freshly generated; never accepted as live trust anchors. */
export function syntheticInvestigation(scenario: ScenarioName = "authorized") {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const destination = generateKeyPairSync("ed25519");
  const tenantId = "synthetic-enterprise", at = "2026-11-30T00:00:00.000Z", owner = "synthetic-owner";
  const actorIds = scenario === "multi-agent" ? ["agent-alpha", "agent-beta"] : ["agent-alpha"];
  const context: InvestigationContext = { tenantId, operatorId: "synthetic-investigator", canInvestigate: true, trustedKeys: new Map([["synthetic-only", publicKey], ["synthetic-destination", destination.publicKey]]), trustedDestinationKeyIds: new Set(["synthetic-destination"]) };
  const evidence: EvidenceRecord[] = [];
  function add(id: string, kind: EvidenceRecord["kind"], payload: Record<string, unknown>, occurredAt = "2026-11-29T00:00:00.000Z") {
    const content = evidenceContent({ id, tenantId, kind, occurredAt, payload: structuredClone(payload) });
    evidence.push({ ...content, digest: hashCanonical(content),
      signature: signAuthorityReceipt(content, { tenantId, receiptId: id, keyId: kind === "OUTCOME" ? "synthetic-destination" : "synthetic-only", privateKey: kind === "OUTCOME" ? destination.privateKey : privateKey }) });
  }
  const grant = { tenantId, scope: ["inspect"], purpose: "forensic-demo", resourceScope: ["synthetic-ledger"],
    policyVersion: "1", issuedAt: "2026-11-01T00:00:00.000Z", expiresAt: "2026-12-31T00:00:00.000Z", revokedAt: null };
  add("authority-root", "AUTHORITY", { ...grant, id: "grant-root", grantorId: tenantId, grantorType: "organization", granteeId: owner, granteeType: "human", maxDelegationDepth: 2,
    revokedAt: scenario === "revoked" ? "2026-11-29T00:00:00.000Z" : null });
  for (const actor of actorIds) {
    add("identity:" + actor, "IDENTITY", { subjectId: actor, ownerId: owner, verifiedAt: "2026-11-01T00:00:00.000Z",
      expiresAt: scenario === "expired" ? "2026-11-28T00:00:00.000Z" : "2026-12-31T00:00:00.000Z", revokedAt: null });
    add("authority:" + actor, "AUTHORITY", { ...grant, id: "grant:" + actor, grantorId: owner, grantorType: "human", granteeId: actor, granteeType: "ai_agent",
      parentGrantId: scenario === "invalid-lineage" ? "missing-parent" : "grant-root", maxDelegationDepth: 0 });
  }
  add("policy-v1", "POLICY", { id: "policy-demo", version: "1", validFrom: "2026-11-01T00:00:00.000Z", validUntil: "2026-12-31T00:00:00.000Z",
    allowedActions: scenario === "review" ? [] : ["inspect"], reviewActions: scenario === "review" ? ["inspect"] : [], deniedActions: [] });
  const action = { workflowId: "demo-workflow", action: "inspect", purpose: "forensic-demo", resource: "synthetic-ledger" };
  const decision = ["revoked", "expired", "invalid-lineage"].includes(scenario) ? "DENY" : scenario === "review" ? "REVIEW" : "ALLOW";
  add("decision-demo", "DECISION", { transactionId: "synthetic-transaction", decidedAt: at, actorIds, action, policyId: "policy-demo", policyVersion: "1", decision }, at);
  add("outcome-demo", "OUTCOME", { transactionId: "synthetic-transaction", sourceClass: "DESTINATION_OBSERVER", status: decision === "ALLOW" ? "SUCCEEDED" : "PREVENTED" }, "2026-11-30T00:00:01.000Z");
  add("replay-demo", "REPLAY", { transactionId: "synthetic-transaction", decisionRef: "decision-demo" }, "2026-11-30T00:00:02.000Z");
  add("memory-demo", "TRUST_MEMORY", { transactionId: "synthetic-transaction", evidenceRefs: ["decision-demo", "outcome-demo"] }, "2026-11-30T00:00:03.000Z");
  const bundle: InvestigationBundle = { version: "replicant-bundle-v1", tenantId, transactionId: "synthetic-transaction", decidedAt: at, actorIds, action,
    evidence: scenario === "missing-evidence" ? evidence.filter(e => e.kind !== "POLICY") : evidence };
  return { bundle, context, privateKey, publicKey };
}
export function syntheticReports() {
  return scenarioNames.map(name => { const { bundle, context } = syntheticInvestigation(name); return { name, report: reconstructDecision(bundle, context),
    simulations: ["ALLOW", "REVIEW", "DENY"].map(choice => simulateHistoricalPolicy(bundle, { allowedActions: choice === "ALLOW" ? ["inspect"] : [], reviewActions: choice === "REVIEW" ? ["inspect"] : [], deniedActions: choice === "DENY" ? ["inspect"] : [] }, context)) }; });
}
