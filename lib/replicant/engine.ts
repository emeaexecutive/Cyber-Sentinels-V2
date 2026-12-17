import type { KeyObject } from "node:crypto";
import { evaluateAuthorityGraph, type AuthorityGrant } from "../core/authority-graph.ts";
import { hashCanonical, hashesEqual, sha256Hex } from "../../src/lib/trust-core/hash.ts";
import { verifyAuthorityReceipt } from "../trust-receipts/authority-signature.ts";
import { keyLifecycleVerdict, type ReceiptKeyPolicy, type HistoricalKeyAnchor } from "../trust-receipts/key-lifecycle.ts";
import type { EvidenceRecord, HistoricalPolicy, HistoricalSimulation, InvestigationBundle, InvestigationReport, Verdict } from "./types.ts";

export class InvestigationError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}
function fail(): never { throw new InvestigationError("INVALID_INVESTIGATION_BUNDLE", 400); }
const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_.:/-]{1,240}$/.test(v);
const time = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 64 && v.every(id) && new Set(v).size === v.length;
const verdict = (v: unknown): v is Verdict => ["ALLOW", "REVIEW", "DENY"].includes(String(v));
const kinds = ["IDENTITY", "AUTHORITY", "AUTHORITY_CHANGE", "POLICY", "DECISION", "OUTCOME", "REPLAY", "TRUST_MEMORY"];
function boundedJson(v: unknown, depth = 0, budget = { left: 20000 }): void {
  if (--budget.left < 0 || depth > 16) fail();
  if (v === null || typeof v === "boolean" || typeof v === "number" && Number.isFinite(v)) return;
  if (typeof v === "string") { if (v.length > 8192) fail(); return; }
  if (!v || typeof v !== "object" || !(Array.isArray(v) ? Object.getPrototypeOf(v) === Array.prototype : [Object.prototype, null].includes(Object.getPrototypeOf(v)))) fail();
  if (Object.values(Object.getOwnPropertyDescriptors(v)).some(d => d.get || d.set)) fail();
  for (const [key, value] of Object.entries(v)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) fail();
    boundedJson(value, depth + 1, budget);
  }
}
export function parseInvestigationBundle(input: unknown): InvestigationBundle {
  boundedJson(input);
  if (Buffer.byteLength(JSON.stringify(input)) > 1_000_000) fail();
  const b = input as InvestigationBundle;
  if (!b || typeof b !== "object" || Object.keys(b).some(k => !["version", "tenantId", "transactionId", "decidedAt", "actorIds", "action", "evidence"].includes(k))) fail();
  if (!b || b.version !== "replicant-bundle-v1" || !id(b.tenantId) || !id(b.transactionId) || !time(b.decidedAt)
    || !strings(b.actorIds) || !b.actorIds.length || b.actorIds.length > 32 || !b.action
    || ![b.action.workflowId, b.action.action, b.action.purpose, b.action.resource].every(id)
    || !Array.isArray(b.evidence) || b.evidence.length > 128) fail();
  if (Object.keys(b.action).some(k => !["workflowId", "action", "purpose", "resource"].includes(k))) fail();
  for (const e of b.evidence) if (!e || !id(e.id) || !id(e.tenantId) || !time(e.occurredAt)
    || !kinds.includes(e.kind) || !e.payload || Array.isArray(e.payload) || typeof e.payload !== "object"
    || typeof e.digest !== "string" || !/^[a-f0-9]{64}$/.test(e.digest)) fail();
  for (const e of b.evidence) if (Object.keys(e).some(k => !["id", "tenantId", "kind", "occurredAt", "payload", "digest", "signature"].includes(k))) fail();
  return structuredClone(b);
}
export type InvestigationContext = { tenantId: string; operatorId: string; canInvestigate: boolean; trustedKeys: ReadonlyMap<string, KeyObject>; trustedDestinationKeyIds?: ReadonlySet<string>;
  keyPolicies?: ReadonlyMap<string, ReceiptKeyPolicy>; historicalKeyAnchors?: ReadonlyMap<string, HistoricalKeyAnchor> };
export function evidenceContent(e: Pick<EvidenceRecord, "id" | "tenantId" | "kind" | "occurredAt" | "payload">) {
  return { id: e.id, tenantId: e.tenantId, kind: e.kind, occurredAt: e.occurredAt, payload: e.payload };
}
function policy(p: Record<string, unknown>): p is Record<string, unknown> & HistoricalPolicy {
  return id(p.id) && id(p.version) && time(p.validFrom) && time(p.validUntil)
    && strings(p.allowedActions) && strings(p.reviewActions) && strings(p.deniedActions);
}
function policyVerdict(action: string, p: Pick<HistoricalPolicy, "allowedActions" | "reviewActions" | "deniedActions">): Verdict {
  if (p.deniedActions.includes(action)) return "DENY";
  if (p.reviewActions.includes(action)) return "REVIEW";
  return p.allowedActions.includes(action) ? "ALLOW" : "DENY";
}
function authority(value: Record<string, unknown>): value is Record<string, unknown> & AuthorityGrant {
  return [value.id, value.tenantId, value.grantorId, value.granteeId].every(id)
    && ["organization", "human", "ai_agent", "machine_identity"].includes(String(value.grantorType))
    && ["organization", "human", "ai_agent", "machine_identity"].includes(String(value.granteeType))
    && strings(value.scope) && time(value.issuedAt) && (value.expiresAt == null || time(value.expiresAt))
    && (value.revokedAt == null || time(value.revokedAt)) && (value.parentGrantId == null || id(value.parentGrantId))
    && ["financialLimit", "executionLimit"].every(field => value[field] == null || Number.isSafeInteger(value[field]) && Number(value[field]) >= 0)
    && Number.isInteger(value.maxDelegationDepth) && Number(value.maxDelegationDepth) >= 0 && Number(value.maxDelegationDepth) <= 32;
}

/** Pure verification: no database, network, model, execution adapter or write port. */
export function reconstructDecision(input: unknown, context: InvestigationContext): InvestigationReport {
  if (!context.canInvestigate || !id(context.operatorId)) throw new InvestigationError("INVESTIGATION_FORBIDDEN", 403);
  const b = parseInvestigationBundle(input);
  if (b.tenantId !== context.tenantId || b.evidence.some(e => e.tenantId !== context.tenantId)) throw new InvestigationError("INVESTIGATION_NOT_FOUND", 404);
  const findings: InvestigationReport["findings"] = [];
  const add = (code: string, refs: string[] = []) => findings.push({ code, evidenceRefs: [...new Set(refs)].sort() });
  const integrity = b.evidence.map(e => ({ evidenceRef: e.id, digestValid: hashesEqual(hashCanonical(evidenceContent(e)), e.digest),
    signatureValid: Boolean(e.signature && verifyAuthorityReceipt(evidenceContent(e), e.signature, { tenantId: b.tenantId, receiptId: e.id, trustedKeys: context.trustedKeys })) }));
  const lifecycleTrusted = b.evidence.map(e => {
    if (!context.keyPolicies) return true; // Explicitly retained legacy mathematical-signature verification.
    const policy = context.keyPolicies.get(e.signature?.keyId ?? ""), key = context.trustedKeys.get(e.signature?.keyId ?? "");
    const result = policy && key ? keyLifecycleVerdict({ policy, key, keyId: e.signature!.keyId, tenantId: b.tenantId,
      purpose: e.kind === "OUTCOME" ? "DESTINATION_OUTCOME" : "AUTHORITY_RECEIPT", eventAt: e.occurredAt,
      mode: "HISTORICAL", anchor: context.historicalKeyAnchors?.get(hashCanonical(e)) }) : { trusted: false, reason: "KEY_LIFECYCLE_METADATA_MISSING" };
    if (!result.trusted) add(result.reason, [e.id]);
    return result.trusted;
  });
  if (new Set(b.evidence.map(e => e.id)).size !== b.evidence.length) add("AMBIGUOUS_EVIDENCE_IDENTITIES", b.evidence.map(e => e.id));
  for (const i of integrity) {
    if (!i.digestValid) add("EVIDENCE_DIGEST_MISMATCH", [i.evidenceRef]);
    if (!i.signatureValid) add("EVIDENCE_ORIGIN_NOT_VERIFIED", [i.evidenceRef]);
  }
  const keyDigest = (keyId: string) => { const key = context.trustedKeys.get(keyId); return key ? sha256Hex(key.export({ type: "spki", format: "der" })) : null; };
  const destinationKeys = new Set([...(context.trustedDestinationKeyIds ?? [])].map(keyDigest).filter(Boolean));
  const authorityKinds = ["IDENTITY", "AUTHORITY", "AUTHORITY_CHANGE", "POLICY", "DECISION"];
  const roleValid = (e: EvidenceRecord) => !authorityKinds.includes(e.kind) || !destinationKeys.has(keyDigest(e.signature?.keyId ?? ""));
  for (const e of b.evidence) if (!roleValid(e)) add("EVIDENCE_SIGNER_ROLE_INVALID", [e.id]);
  const trusted = b.evidence.filter((e, n) => integrity[n].digestValid && integrity[n].signatureValid && lifecycleTrusted[n] && roleValid(e));
  const unsupportedLinks = new Set<string>();
  for (const e of trusted) if (["OUTCOME", "AUTHORITY_CHANGE", "REPLAY", "TRUST_MEMORY"].includes(e.kind) && e.payload.transactionId !== b.transactionId) add("EVIDENCE_CONTEXT_CONTRADICTION", [e.id]);
  const select = (kind: EvidenceRecord["kind"]) => trusted.filter(e => e.kind === kind);
  const decisions = select("DECISION"), policies = select("POLICY");
  const d = decisions.length === 1 ? decisions[0] : null;
  const p = policies.length === 1 && policy(policies[0].payload) ? policies[0] : null;
  if (!d) add("MISSING_OR_CONTRADICTORY_DECISION", decisions.map(e => e.id));
  if (!p) add("MISSING_OR_CONTRADICTORY_POLICY", policies.map(e => e.id));
  let recordedDecision: Verdict | null = null;
  if (d) {
    const v = d.payload;
    if (v.transactionId !== b.transactionId || v.decidedAt !== b.decidedAt || !verdict(v.decision)
      || !strings(v.actorIds) || JSON.stringify([...v.actorIds].sort()) !== JSON.stringify([...b.actorIds].sort())
      || !v.action || typeof v.action !== "object" || Array.isArray(v.action) || hashCanonical(v.action as Record<string, unknown>) !== hashCanonical(b.action)
      || !p || v.policyId !== p.payload.id || v.policyVersion !== p.payload.version) add("DECISION_CONTEXT_CONTRADICTION", [d.id, ...(p ? [p.id] : [])]);
    else recordedDecision = v.decision;
  }
  const trustedById = new Map(trusted.map(e => [e.id, e]));
  for (const e of select("REPLAY")) {
    const target = id(e.payload.decisionRef) ? trustedById.get(e.payload.decisionRef) : undefined;
    if (!target || target.kind !== "DECISION" || target.id !== d?.id || Date.parse(e.occurredAt) < Date.parse(target.occurredAt)) {
      unsupportedLinks.add(e.id); add("REPLAY_DECISION_LINK_INVALID", [e.id, ...(target ? [target.id] : [])]);
    }
  }
  for (const e of select("TRUST_MEMORY")) {
    const refs = e.payload.evidenceRefs;
    if (!strings(refs) || !refs.length || !d || !refs.includes(d.id)
      || refs.some(ref => !trustedById.has(ref) || trustedById.get(ref)!.kind === "TRUST_MEMORY" || Date.parse(trustedById.get(ref)!.occurredAt) > Date.parse(e.occurredAt))) {
      unsupportedLinks.add(e.id); add("TRUST_MEMORY_LINK_INVALID", [e.id]);
    }
  }
  const at = Date.parse(b.decidedAt);
  if (p && (Date.parse(String(p.payload.validFrom)) > at || Date.parse(String(p.payload.validUntil)) <= at || Date.parse(p.occurredAt) > at)) add("HISTORICAL_POLICY_UNAVAILABLE", [p.id]);
  const grants = select("AUTHORITY");
  for (const g of grants) if (!authority(g.payload) || g.payload.tenantId !== b.tenantId || Date.parse(g.occurredAt) > at) add("AUTHORITY_RECORD_INVALID", [g.id]);
  const validGrants = grants.filter(g => authority(g.payload) && g.payload.tenantId === b.tenantId).map(g => g.payload as unknown as AuthorityGrant);
  const grantIds = new Set(validGrants.map(g => g.id));
  if (grantIds.size !== validGrants.length) add("AMBIGUOUS_AUTHORITY_IDENTITIES", grants.map(g => g.id));
  for (const g of validGrants) if (g.parentGrantId && !grantIds.has(g.parentGrantId)) add("MISSING_PARENT_AUTHORITY", grants.filter(e => e.payload.id === g.id).map(e => e.id));
  const agents = b.actorIds.map(actorId => {
    const identities = select("IDENTITY").filter(e => e.payload.subjectId === actorId);
    const identity = identities.length === 1 ? identities[0] : null;
    const identityRefs = identities.map(e => e.id);
    let identityActive = false;
    if (!identity || !id(identity.payload.ownerId) || !time(identity.payload.verifiedAt) || !time(identity.payload.expiresAt)
      || !(identity.payload.revokedAt == null || time(identity.payload.revokedAt))) add("MISSING_OR_CONTRADICTORY_IDENTITY", identityRefs);
    else {
      if (Date.parse(identity.occurredAt) > at || Date.parse(identity.payload.verifiedAt) > at) add("HISTORICAL_IDENTITY_UNAVAILABLE", identityRefs);
      identityActive = Date.parse(identity.payload.verifiedAt) <= at && Date.parse(identity.occurredAt) <= at
        && Date.parse(identity.payload.expiresAt) > at && (identity.payload.revokedAt == null || Date.parse(identity.payload.revokedAt) > at);
      if (!identityActive) add("IDENTITY_NOT_VALID_AT_DECISION", identityRefs);
    }
    let graph;
    try { graph = evaluateAuthorityGraph({ tenantId: b.tenantId, subjectId: actorId, workflowId: b.action.workflowId,
      action: b.action.action, purpose: b.action.purpose, resource: b.action.resource, evaluatedAt: b.decidedAt,
      policyVersion: p ? String(p.payload.version) : undefined, grants: validGrants }); }
    catch { add("AUTHORITY_RECORD_INVALID", grants.map(e => e.id)); }
    const authorityRefs = grants.map(e => e.id);
    if (!validGrants.some(g => g.granteeId === actorId)) add("MISSING_AUTHORITY", authorityRefs);
    if (graph?.valid && identity && identity.payload.ownerId !== graph.accountableHumanId) {
      identityActive = false; add("IDENTITY_OWNER_AUTHORITY_CONTRADICTION", [...identityRefs, ...authorityRefs]);
    }
    if (!graph?.valid) add("AUTHORITY_NOT_VALID_AT_DECISION", authorityRefs);
    return { id: actorId, identityEvidence: identityRefs, authorityEvidence: authorityRefs,
      validAtDecision: identityActive && graph?.valid === true, chain: (graph?.chain ?? []).map(g => ({ id: g.id, tenantId: g.tenantId,
        grantorId: g.grantorId, grantorType: g.grantorType, granteeId: g.granteeId, granteeType: g.granteeType,
        scope: g.scope, maxDelegationDepth: g.maxDelegationDepth, issuedAt: g.issuedAt, expiresAt: g.expiresAt ?? null,
        revokedAt: g.revokedAt ?? null, parentGrantId: g.parentGrantId ?? null,
        financialLimit: g.financialLimit ?? null, executionLimit: g.executionLimit ?? null })) };
  });
  const outcomes = select("OUTCOME");
  // A dual-role/aliased key cannot become an independent destination merely
  // because its authority records were rejected by the role check above.
  const authoritySigners = new Set(b.evidence.filter((e, n) => integrity[n].digestValid && integrity[n].signatureValid
    && authorityKinds.includes(e.kind)).map(e => keyDigest(e.signature!.keyId)));
  const observed = outcomes.filter(e => e.payload.transactionId === b.transactionId && e.payload.sourceClass === "DESTINATION_OBSERVER"
    && ["SUCCEEDED", "PREVENTED"].includes(String(e.payload.status)) && Date.parse(e.occurredAt) >= at
    && context.trustedDestinationKeyIds?.has(e.signature!.keyId) && !authoritySigners.has(keyDigest(e.signature!.keyId)));
  if (!observed.length) add("DESTINATION_OUTCOME_NOT_ESTABLISHED", outcomes.map(e => e.id));
  if (new Set(observed.map(e => e.payload.status)).size > 1) add("CONTRADICTORY_DESTINATION_OUTCOMES", observed.map(e => e.id));
  if (recordedDecision && recordedDecision !== "ALLOW" && observed.some(e => e.payload.status === "SUCCEEDED")) add("EXECUTION_CONTRADICTS_RECORDED_RESTRICTION", [d!.id, ...observed.map(e => e.id)]);
  // The integrated execution profile binds independent destination observations
  // to the canonical request. Legacy bundles remain readable but cannot acquire
  // effect-count or ordering claims they never supplied evidence for.
  const requestDigest = typeof d?.payload.requestDigest === "string" && /^[a-f0-9]{64}$/.test(d.payload.requestDigest) ? d.payload.requestDigest : null;
  let effectCount: number | null = null;
  let changedBefore: boolean | null = null;
  let requestAuthorityValid = true;
  let qualifiedObservations = observed;
  const changes = select("AUTHORITY_CHANGE");
  if (d?.payload.executionProfile === "agent-evaluation-v1") {
    if (!requestDigest) add("CANONICAL_REQUEST_DIGEST_MISSING", [d.id]);
    const canonicalRequest = d.payload.canonicalRequest;
    if (!canonicalRequest || typeof canonicalRequest !== "object" || Array.isArray(canonicalRequest)
      || hashCanonical(canonicalRequest as Record<string, unknown>) !== requestDigest) add("CANONICAL_REQUEST_DIGEST_INVALID", [d.id]);
    else {
      const request = canonicalRequest as Record<string, unknown>;
      requestAuthorityValid = request.tenantId === b.tenantId && b.actorIds.includes(String(request.agentId));
      if (request.tool !== b.action.action || request.destination !== b.action.resource || request.policyVersion !== p?.payload.version) add("CANONICAL_REQUEST_CONTEXT_INVALID", [d.id]);
    }
    const qualified = observed.filter(e => {
      const count = e.payload.effectCount;
      const rows = e.payload.destinationRowDigests;
      const valid = requestDigest && e.payload.requestDigest === requestDigest
        && Number.isSafeInteger(count) && Number(count) >= 0
        && Array.isArray(rows) && rows.length === count && rows.every(value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value)) && new Set(rows).size === rows.length
        && time(e.payload.attemptedAt) && Date.parse(e.payload.attemptedAt) >= at
        && (count === 0 ? e.payload.status === "PREVENTED" && e.payload.committedAt === null
          : e.payload.status === "SUCCEEDED" && time(e.payload.committedAt)
            && Date.parse(e.payload.committedAt) >= at && Date.parse(e.payload.committedAt) <= Date.parse(e.occurredAt));
      if (!valid) add("DESTINATION_REQUEST_OR_COUNT_INVALID", [e.id, d.id]);
      return valid;
    });
    const counts = new Set(qualified.map(e => Number(e.payload.effectCount)));
    qualifiedObservations = qualified;
    if (counts.size > 1) add("CONTRADICTORY_DESTINATION_EFFECT_COUNTS", qualified.map(e => e.id));
    if (counts.size === 1) effectCount = [...counts][0];
    if (qualified.length !== observed.length) effectCount = null;
    if (effectCount !== null && effectCount > 1) add("DUPLICATE_LOGICAL_EXECUTION_EFFECTS", qualified.map(e => e.id));
    changedBefore = false;
    for (const change of changes) {
      if (!id(change.payload.authorityId) || !grantIds.has(String(change.payload.authorityId))
        || !["REVOKED", "EXPIRED", "CANCELLED"].includes(String(change.payload.state))
        || (Date.parse(change.occurredAt) < at && !validGrants.some(g => g.id === change.payload.authorityId
          && (change.payload.state === "EXPIRED" ? g.expiresAt : g.revokedAt) === change.occurredAt))) {
        add("AUTHORITY_CHANGE_INVALID", [change.id]); continue;
      }
      for (const outcome of qualified) {
        const boundary = outcome.payload.committedAt ?? outcome.payload.attemptedAt;
        if (Date.parse(change.occurredAt) <= Date.parse(String(boundary))) {
          changedBefore = true;
          if (Number(outcome.payload.effectCount) > 0) add("COMMIT_AFTER_AUTHORITY_CHANGE", [change.id, outcome.id]);
        }
      }
    }
    if (!qualified.length) { effectCount = null; changedBefore = null; }
  }
  const reconstructedDecision = p ? (agents.every(a => a.validAtDecision) && requestAuthorityValid ? policyVerdict(b.action.action, p.payload as unknown as HistoricalPolicy) : "DENY") : null;
  if (recordedDecision && reconstructedDecision && recordedDecision !== reconstructedDecision) add("RECORDED_DECISION_CONTRADICTS_VERIFIED_FACTS", [d!.id, p!.id, ...agents.flatMap(a => [...a.identityEvidence, ...a.authorityEvidence])]);
  // Invalid historical authority/identity is a supported denial, not missing evidence.
  const incomplete = findings.some(f => !["IDENTITY_NOT_VALID_AT_DECISION", "AUTHORITY_NOT_VALID_AT_DECISION"].includes(f.code));
  const result = { version: "replicant-report-v1" as const, tenantId: b.tenantId, transactionId: b.transactionId, decidedAt: b.decidedAt,
    status: incomplete ? "INCONCLUSIVE" as const : "VERIFIED" as const, recordedDecision, reconstructedDecision, findings, integrity,
    keyTrust: { mode: context.keyPolicies ? "LIFECYCLE_ENFORCED" as const : "LEGACY_SIGNATURE_ONLY" as const,
      metadataDigest: context.keyPolicies ? hashCanonical({ keyPolicies: [...context.keyPolicies].sort(([a], [z]) => a.localeCompare(z)) }) : null,
      trustedEvidenceRefs: context.keyPolicies ? trusted.map(e => e.id) : [],
      untrustedEvidenceRefs: context.keyPolicies ? b.evidence.filter(e => !trusted.includes(e)).map(e => e.id) : [] },
    conclusionEvidenceRefs: trusted.filter(e => !unsupportedLinks.has(e.id)).map(e => e.id).sort(), policyEvidenceRefs: policies.map(e => e.id), decisionEvidenceRefs: decisions.map(e => e.id),
    timeline: b.evidence.map(e => ({ evidenceRef: e.id, kind: e.kind, occurredAt: e.occurredAt })).sort((a, z) => Date.parse(a.occurredAt) - Date.parse(z.occurredAt) || a.evidenceRef.localeCompare(z.evidenceRef)),
    agents, execution: { status: qualifiedObservations.length ? "SIGNED_DESTINATION_OBSERVATION" as const : "NOT_ESTABLISHED" as const, evidenceRefs: qualifiedObservations.map(e => e.id), observations: qualifiedObservations.map(e => ({ evidenceRef: e.id, status: String(e.payload.status) })),
      effectCount, committed: effectCount === null ? null : effectCount > 0, requestDigest, authorityChangedBeforeExecution: changedBefore, authorityChangeEvidenceRefs: changes.map(e => e.id) }, readOnly: true as const, executable: false as const };
  return { ...result, reportDigest: hashCanonical(result) };
}

/** A counterfactual policy evaluation never changes historical evidence or authority. */
export function simulateHistoricalPolicy(input: unknown, candidate: unknown, context: InvestigationContext): HistoricalSimulation {
  boundedJson(candidate);
  const p = candidate as HistoricalSimulation["policy"];
  if (!p || !strings(p.allowedActions) || !strings(p.reviewActions) || !strings(p.deniedActions)
    || Object.keys(p).some(k => !["allowedActions", "reviewActions", "deniedActions"].includes(k))) fail();
  const b = parseInvestigationBundle(input), report = reconstructDecision(b, context);
  return { hypothetical: true, executable: false, authorityRestored: false, originalReportDigest: report.reportDigest,
    decision: report.status !== "VERIFIED" ? "INCONCLUSIVE" : report.agents.every(a => a.validAtDecision) ? policyVerdict(b.action.action, p) : "DENY",
    policy: structuredClone(p), evidenceRefs: report.integrity.filter(i => i.digestValid && i.signatureValid).map(i => i.evidenceRef) };
}
