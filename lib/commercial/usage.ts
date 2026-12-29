import { createHash } from "node:crypto";
import { investigateRequest } from "../replicant/service.ts";
import type { InvestigationContext } from "../replicant/engine.ts";
import type { InvestigationBundle, InvestigationReport } from "../replicant/types.ts";
import { CommercialError, catalog, type CommercialModule, type Meter } from "./catalog.ts";

export type UsageRecord = {
  version: "commercial-usage-v1"; tenantId: string; operationId: string; agentId: string;
  module: CommercialModule; meter: Meter; decision: "ALLOW" | "REVIEW" | "DENY" | "UNKNOWN";
  outcome: "SUCCEEDED" | "BLOCKED" | "UNKNOWN"; evidenceRef: string; evidenceDigest: string;
  requestDigest: string | null; pricingVersion: string; eligibility: "ELIGIBLE" | "EXCLUDED" | "PENDING_RECONCILIATION";
  reconciliation: "VERIFIED" | "REQUIRED"; occurredAt: string; units: number; environment: "test" | "simulation";
};
const purposes: Record<string,{module:CommercialModule;meter:Meter}> = {
  NATIVE_IDENTITY_VERIFICATION:{module:"KYA",meter:"identity_verification"},
  GOVERNED_ACTION:{module:"TENENTE",meter:"governed_action"},
  MULTI_AGENT_GOVERNED_ACTION:{module:"TENENTE_SWARM",meter:"governed_action"},
  ENHANCED_INVESTIGATION:{module:"REPLICANT",meter:"enhanced_investigation"},
  CRYPTOGRAPHIC_ASSURANCE:{module:"CIPHER",meter:"governed_action"},
  TREASURY_PAYMENT:{module:"TREASURY_AML",meter:"protected_transaction"},
  AML_RISK_ASSESSMENT:{module:"TREASURY_AML",meter:"aml_assessment"},
};
export function usageFingerprint(value: UsageRecord) {
  const keys = Object.keys(value).sort();
  return createHash("sha256").update(JSON.stringify(value,keys)).digest("hex");
}
/** No caller-supplied ALLOW, completion flag or price can establish eligibility.
 * Trusted keys and investigator/tenant authority are resolved by the server.
 * Non-financial modules need a signed completion artifact, never a claimed saving.
 */
export function verifyUsage(bundle: InvestigationBundle, context: InvestigationContext,
  environment: "test" | "simulation" = "test"): { usage: UsageRecord; report: InvestigationReport } {
  if (!["test","simulation"].includes(environment)) throw new CommercialError("LIVE_COMMERCIAL_BILLING_NOT_AUTHORIZED",403);
  const { report } = investigateRequest({ bundle },context);
  if (report.tenantId !== context.tenantId) throw new CommercialError("COMMERCIAL_TENANT_MISMATCH",403);
  const product = purposes[bundle.action.purpose];
  if (!product) throw new CommercialError("COMMERCIAL_CAPABILITY_NOT_MAPPED",422);
  if((bundle.action.action==="PAYMENT")!==(product.meter==="protected_transaction"))throw new CommercialError("COMMERCIAL_CAPABILITY_EVIDENCE_MISMATCH",422);
  // This identifier is the signed business operation/request, not a new HTTP retry ID.
  // REPLICANT binds requestDigest to signed outcome and decision evidence.
  const decision = report.recordedDecision ?? "UNKNOWN";
  const actor = bundle.actorIds[0];
  if (!actor || bundle.actorIds.length !== 1) throw new CommercialError("COMMERCIAL_AGENT_BINDING_REQUIRED",422);
  if (!report.integrity.length || report.integrity.some(e => !e.digestValid || !e.signatureValid)) {
    throw new CommercialError("COMMERCIAL_EVIDENCE_NOT_AUTHENTICATED",422);
  }
  const decisionEvidence = bundle.evidence.find(e => e.kind === "DECISION" && report.decisionEvidenceRefs.includes(e.id));
  const request = decisionEvidence?.payload.canonicalRequest as Record<string,unknown> | undefined;
  const operationKey = request?.idempotencyKey ?? request?.requestId;
  if (typeof operationKey !== "string" || !/^[A-Za-z0-9_.:/-]{1,240}$/.test(operationKey)) {
    throw new CommercialError("SIGNED_BUSINESS_OPERATION_KEY_REQUIRED",422);
  }
  const operationId = createHash("sha256").update(JSON.stringify([report.tenantId,actor,operationKey])).digest("hex");
  const signedRequestDigest=decisionEvidence?.payload.requestDigest;
  if(typeof signedRequestDigest!=="string"||!/^[a-f0-9]{64}$/.test(signedRequestDigest))throw new CommercialError("SIGNED_REQUEST_DIGEST_REQUIRED",422);
  const verified = report.status === "VERIFIED" && report.integrity.length > 0 && report.integrity.every(e => e.digestValid && e.signatureValid);
  const successful = verified && decision === "ALLOW" && report.reconstructedDecision === "ALLOW" && report.execution.status === "SIGNED_DESTINATION_OBSERVATION" &&
    report.execution.committed === true && report.execution.effectCount === 1 && !!report.execution.requestDigest &&
    report.agents.some(a => a.id === actor && a.validAtDecision);
  const excluded = verified && report.execution.status === "SIGNED_DESTINATION_OBSERVATION" && report.execution.effectCount === 0 && report.execution.committed === false;
  return { report, usage:{ version:"commercial-usage-v1",tenantId:report.tenantId,operationId,agentId:actor,
    ...product,decision,outcome:successful?"SUCCEEDED":excluded?"BLOCKED":"UNKNOWN",evidenceRef:`replicant:${report.transactionId}`,
    evidenceDigest:report.reportDigest,requestDigest:signedRequestDigest,pricingVersion:catalog().version,
    eligibility:successful?"ELIGIBLE":excluded?"EXCLUDED":"PENDING_RECONCILIATION",reconciliation:verified?"VERIFIED":"REQUIRED",
    occurredAt:report.decidedAt,units:successful?1:0,environment } };
}

export interface UsageStore { record(usage: UsageRecord): Promise<{id:string;duplicate:boolean;chargeMicroEur:string;status:string}>; }
/** Observer only: never calls an execution adapter, grants authority or retries the operation. */
export async function meterOutcome(bundle: InvestigationBundle, context: InvestigationContext, store: UsageStore) {
  const verified = verifyUsage(bundle,context);
  try { const result=await store.record(verified.usage);return {...result,status:"RECORDED" as const,billingState:result.status,reportDigest:verified.report.reportDigest}; }
  catch { return {status:"BILLING_PENDING_RECONCILIATION" as const, operationId:verified.usage.operationId,
    evidenceRef:verified.usage.evidenceRef, executionRetried:false, authorityExpanded:false}; }
}
