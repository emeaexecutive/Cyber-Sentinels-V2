import type { AuthorityGrant } from "../core/authority-graph";
import type { AuthorityReceiptSignature } from "../trust-receipts/authority-signature";

export type Verdict = "ALLOW" | "REVIEW" | "DENY";
export type EvidenceKind = "IDENTITY" | "AUTHORITY" | "AUTHORITY_CHANGE" | "POLICY" | "DECISION" | "OUTCOME" | "REPLAY" | "TRUST_MEMORY";
export type EvidenceRecord = {
  id: string; tenantId: string; kind: EvidenceKind; occurredAt: string;
  payload: Record<string, unknown>; digest: string; signature?: AuthorityReceiptSignature;
};
export type HistoricalPolicy = {
  id: string; version: string; validFrom: string; validUntil: string;
  allowedActions: string[]; reviewActions: string[]; deniedActions: string[];
};
export type InvestigationBundle = {
  version: "replicant-bundle-v1"; tenantId: string; transactionId: string; decidedAt: string;
  actorIds: string[]; action: { workflowId: string; action: string; purpose: string; resource: string };
  evidence: EvidenceRecord[];
};
export type Finding = { code: string; evidenceRefs: string[] };
export type InvestigationReport = {
  version: "replicant-report-v1"; tenantId: string; transactionId: string; decidedAt: string;
  status: "VERIFIED" | "INCONCLUSIVE"; recordedDecision: Verdict | null; reconstructedDecision: Verdict | null;
  findings: Finding[];
  conclusionEvidenceRefs: string[]; policyEvidenceRefs: string[]; decisionEvidenceRefs: string[];
  integrity: { evidenceRef: string; digestValid: boolean; signatureValid: boolean }[];
  keyTrust: { mode: "LIFECYCLE_ENFORCED" | "LEGACY_SIGNATURE_ONLY"; metadataDigest: string | null; trustedEvidenceRefs: string[]; untrustedEvidenceRefs: string[] };
  timeline: { evidenceRef: string; kind: EvidenceKind; occurredAt: string }[];
  agents: { id: string; identityEvidence: string[]; authorityEvidence: string[]; validAtDecision: boolean; chain: AuthorityGrant[] }[];
  execution: { status: "SIGNED_DESTINATION_OBSERVATION" | "NOT_ESTABLISHED"; evidenceRefs: string[]; observations: { evidenceRef: string; status: string }[];
    effectCount: number | null; committed: boolean | null; requestDigest: string | null; authorityChangedBeforeExecution: boolean | null; authorityChangeEvidenceRefs: string[] };
  readOnly: true; executable: false; reportDigest: string;
};
export type HistoricalSimulation = {
  hypothetical: true; executable: false; authorityRestored: false;
  originalReportDigest: string; decision: Verdict | "INCONCLUSIVE";
  policy: Pick<HistoricalPolicy, "allowedActions" | "reviewActions" | "deniedActions">;
  evidenceRefs: string[];
};
