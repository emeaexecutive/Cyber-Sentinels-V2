import assert from "node:assert/strict";
import { resolveModelApproval, MODEL_APPROVAL_EVIDENCE } from "../lib/trust-fabric/model-approval.ts";
import { modelApprovalFixture } from "./fixtures/model-approval.mjs";
import test from "node:test";

import { executeCanonicalTrustTransaction } from "../src/lib/trust-transaction/canonical.ts";
import { authorizeValeTrust } from "../src/lib/trust-fabric/vale.ts";
import { normalizeProviderNeutralEvidence, referenceProviderAdapters } from "../lib/providers/adapters.ts";
import { hashCanonical } from "../src/lib/trust-core/hash.ts";
import { createAgentAlphaTrustTwinDemo } from "../lib/trust-fabric/trust-twin.ts";
import { createSentinelOperations } from "../lib/trust-fabric/sentinel-agents.ts";
import { createApprovedModelStateBaseline, createCurrentObservedModelState } from "../lib/trust-fabric/model-state-integrity.ts";

const requestedAt = "2026-08-06T10:00:00.000Z";
const tenantId = "10000000-0000-4000-8000-000000000001";
const actorId = "10000000-0000-4000-8000-000000000002";
const subjectId = "10000000-0000-4000-8000-000000000003";
const workflowId = "10000000-0000-4000-8000-000000000004";

test("trusted model approval survives runtime failure and caller self-approval cannot replace it", async () => {
  const { row, binding } = modelApprovalFixture();
  const approved = resolveModelApproval(row, binding);
  for (const runtime of ["PASSED", "FAILED"]) {
    const harness = dependencies({ evidence: [evidence(), evidence({ type: MODEL_APPROVAL_EVIDENCE }), evidence({ type: "RUNTIME_CHECK", outcome: runtime })] });
    harness.deps.loadTrustedModelState = async () => approved;
    const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: `model-approved-runtime-${runtime}` }), harness.deps);
    assert.equal(receipt.decision, runtime === "PASSED" ? "ALLOW" : "DENY");
    assert.equal(receipt.decisionTimeSnapshot.modelApproval.status, "APPROVED");
    assert.equal(receipt.decisionTimeSnapshot.modelStateIntegrity.modelIntegrityState, "EXACT_MATCH");
    if (runtime === "FAILED") {
      assert.ok(receipt.reasonCodes.includes("NEGATIVE_PROVIDER_EVIDENCE"));
      assert.equal(harness.calls.includes("requestExternalExecutionIfAllowed"), false);
    }
  }
  for (const state of ["UNKNOWN", "REVOKED", "UNAPPROVED", "EXPIRED", "CONFLICTED"]) {
    const harness = dependencies({ authority: authority({ requiredEvidenceTypes: ["IDENTITY_SESSION", MODEL_APPROVAL_EVIDENCE] }), evidence: [evidence(), evidence({ type: MODEL_APPROVAL_EVIDENCE })] });
    harness.deps.loadTrustedModelState = async () => ({ approval: { ...approved.approval, status: state, reason: `MODEL_APPROVAL_${state}` }, integrity: null });
    const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: `self-approved-model-${state}`, modelStateIntegrity: "approved", deploymentContext: { approvedModelState: approved.integrity.approvedModelState, currentObservedModelState: approved.integrity.observedModelState } }), harness.deps);
    assert.equal(receipt.decision, ["UNKNOWN", "EXPIRED"].includes(state) ? "REVIEW" : "DENY");
    assert.equal(receipt.decisionTimeSnapshot.modelApproval.status, state);
    assert.equal(receipt.decisionTimeSnapshot.modelStateIntegrity, null);
    assert.equal(harness.calls.includes("requestExternalExecutionIfAllowed"), false);
    for (const artifact of ["persistDecision", "appendReplay", "emitMaterialTrustMemory"]) assert.ok(harness.calls.includes(artifact));
  }
});

function trustObject() {
  return {
    enterpriseId: tenantId,
    subjectType: "ai_agent",
    subjectId,
    displayIdentity: "Settlement Agent",
    subject: { type: "ai_agent", id: subjectId, displayName: "Settlement Agent" },
    identityState: "verified",
    authorityState: "verified",
    environmentState: "verified",
    scopeState: "verified",
    evidenceCompleteness: "complete",
    trustState: "verified",
    providerState: "available",
    activeContradictions: [], activeIncidents: [], activeReviews: [], correctiveActions: [],
    trustDnaReference: null, continuousTrustReference: null, policyId: "policy-settlement",
    canonicalDigest: "stored", currentTrustState: "verified", trustDnaProfileReference: null,
    continuousTrustStateReference: null,
    contradictionSummary: { count: 0, highestState: null, references: [] },
    activeReviewSummary: { count: 0, required: false, references: [] },
    incidentSummary: { count: 0, highestState: null, references: [] },
    replayReference: null, trustMemoryReference: null, evidenceGraphNodeReference: { type: "node", id: "node-subject" },
    lastEvaluatedAt: "2026-08-06T09:00:00.000Z", policyVersion: "1.0.0",
    correlationId: "10000000-0000-4000-8000-000000000005",
  };
}

function authority(overrides = {}) {
  return {
    contractId: "10000000-0000-4000-8000-000000000006",
    enterpriseId: tenantId,
    subject: { type: "ai_agent", id: subjectId, displayName: "Settlement Agent" },
    workflow: { id: workflowId, objective: "settle_invoice" },
    subjectType: "ai_agent", subjectId, workflowId,
    authorizedObjective: "settle_invoice",
    requiredIdentityState: "verified", requiredAuthority: ["settle_invoice"],
    requiredEnvironmentState: "verified", permittedScope: ["settle_invoice"],
    permittedProviders: ["hopae_connect"], requiredEvidenceTypes: ["IDENTITY_SESSION"],
    maximumEvidenceAgeSeconds: 3600, monitoringRequirements: ["runtime"], humanReviewThresholds: [],
    contradictionPolicy: "pause", incidentThreshold: "critical",
    expiresAt: "2026-08-07T10:00:00.000Z", revokedAt: null, revocationState: "active",
    issuer: "risk-owner", approver: "governance-owner", policyId: "policy-settlement", policyVersion: "1.0.0",
    authorityVersion: "authority:settlement:v1",
    evidenceReferences: [{ type: "authority_grant", id: "authority-evidence-1" }], issuedAt: "2026-08-05T10:00:00.000Z",
    ...overrides,
  };
}

function evidence(overrides = {}) {
  return {
    reference: "10000000-0000-4000-8000-000000000007",
    type: "IDENTITY_SESSION", providerId: "hopae_connect", providerEventId: "hopae-event-77",
    providerSessionId: "hopae-session-77", outcome: "PASSED",
    observedAt: "2026-08-06T09:30:00.000Z", expiresAt: "2026-08-06T11:30:00.000Z",
    sourceDigest: "a".repeat(64), assuranceLevel: 0.9,
    correlationId: "10000000-0000-4000-8000-000000000008",
    ...overrides,
  };
}

function transactionInput(overrides = {}) {
  return {
    trustObject: { subjectType: "ai_agent", subjectId },
    action: { type: "settle_invoice", purpose: "settle_invoice", resource: "invoice:4488", environment: "sandbox", payloadDigest: "b".repeat(64) },
    idempotencyKey: "settlement-4488-attempt-1",
    requestedAt,
    ...overrides,
  };
}

function operationalEntity(overrides = {}) {
  return {
    entityId: subjectId,
    enterpriseId: tenantId,
    entityType: "ai_agent",
    displayReference: "Settlement Agent",
    canonicalTrustObjectId: subjectId,
    lifecycleState: "active",
    accountableOwnerId: "owner:settlement",
    organizationReference: "organization:acme",
    providerReferences: ["hopae_connect"],
    externalIdentityReferences: [],
    identityProfileReference: subjectId,
    currentAuthorityReferences: [authority().contractId],
    environmentReferences: ["sandbox"],
    workflowReferences: ["settle_invoice"],
    currentTrustState: "verified",
    currentEvidenceState: "current",
    currentConsequenceClassification: "low",
    createdAt: requestedAt,
    updatedAt: requestedAt,
    suspendedAt: null,
    revokedAt: null,
    supersedesEntityVersionId: null,
    canonicalDigest: "e".repeat(64),
    ...overrides,
  };
}

test("provider-verified World identity evidence is evaluated by the canonical authority and policy engine", async () => {
  const worldEvidence = evidence({
    type: "PROOF_OF_PERSONHOOD",
    providerId: "world_id",
    providerEventId: "world-id:rp:subject-digest",
    providerSessionId: "world-id:rp:subject-digest",
    sourceClassification: "identity_provider_asserted",
    serverVerified: true,
    normalizedEvidence: {
      provider: "world_id",
      verificationStatus: "verified",
      environment: "sandbox",
      action: "cyber-sentinels-verify",
      applicationId: "app_staging_test",
      relyingPartyId: "rp_staging_test",
      subjectDigest: "9".repeat(64),
    },
  });
  const harness = dependencies({
    evidence: [worldEvidence],
    authority: authority({ permittedProviders: ["world_id"], requiredEvidenceTypes: ["PROOF_OF_PERSONHOOD"] }),
  });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "world-identity-canonical-allow" }), harness.deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.equal(receipt.evidence[0].providerId, "world_id");
  const normalized = receipt.providerNeutralEvidence.find((item) => item.providerId === "world_id");
  assert.equal(normalized.providerClass, "IDENTITY_PROVIDER");
  assert.equal(normalized.evidenceContext.verificationStatus, "verified");
  assert.equal(normalized.evidenceContext.subjectDigest, "9".repeat(64));
  for (const artifact of ["persistDecision", "extendEvidenceGraph", "appendReplay", "emitMaterialTrustMemory"]) assert.ok(harness.calls.includes(artifact));
});

test("canonical transaction integrates optional external-effect authority boundaries", async () => {
  const scopedAuthority = authority({
    requiredAuthority: ["settle_invoice", "external_effect:ARTIFACT_PUBLICATION", "credential:credential:invoice", "channel:channel:invoice-api"],
    authorityScope: { permittedActions: ["settle_invoice"], permittedTools: ["settle_invoice"], permittedTargets: ["invoice:4488"], environments: ["sandbox"], dataBoundary: "INTERNAL", financialLimit: null, executionLimit: 1 },
  });
  const harness = dependencies({ authority: scopedAuthority });
  const allowed = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "boundary-allow",
    managedControl: { externalEffectBoundary: { target: "invoice:4488", externalEffect: "ARTIFACT_PUBLICATION", credentialReference: "credential:credential:invoice", externalChannel: "channel:invoice-api" } },
  }), harness.deps);
  assert.equal(allowed.decision, "ALLOW");
  assert.ok(harness.persisted[0].reasonCodes.includes("TARGET_AUTHORITY_VERIFIED"));
  assert.equal(harness.persisted[0].action.resource, "invoice:4488");

  const targetDenied = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "boundary-target-deny",
    action: { ...transactionInput().action, resource: "invoice:other" },
    managedControl: { externalEffectBoundary: { target: "invoice:other", externalEffect: "ARTIFACT_PUBLICATION" } },
  }), harness.deps);
  assert.equal(targetDenied.decision, "DENY");
  assert.ok(targetDenied.reasonCodes.includes("TARGET_OUT_OF_SCOPE"));

  const effectDenied = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "boundary-effect-deny",
    managedControl: { externalEffectBoundary: { target: "invoice:4488", externalEffect: "ACCOUNT_CREATION" } },
  }), harness.deps);
  assert.equal(effectDenied.decision, "DENY");
  assert.ok(effectDenied.reasonCodes.includes("EXTERNAL_EFFECT_UNAUTHORIZED"));
});

test("canonical transaction preserves optional Purpose Lineage in the shared decision path", async () => {
  const allowed = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "purpose-lineage-allow",
    managedControl: { purposeLineage: { declaredPurpose: "settle_invoice", observedPurpose: "settle_invoice", purposeEvidence: ["purpose:evidence:1"] } },
  }), dependencies().deps);
  assert.equal(allowed.decision, "ALLOW");
  assert.ok(allowed.reasonCodes.includes("DECLARED_PURPOSE_VERIFIED"));

  const drift = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "purpose-lineage-drift",
    managedControl: { purposeLineage: { declaredPurpose: "settle_invoice", observedPurpose: "credential_harvesting", purposeEvidence: ["purpose:evidence:2"] } },
  }), dependencies().deps);
  assert.equal(drift.decision, "REVIEW");
  assert.ok(drift.reasonCodes.includes("PURPOSE_DRIFT"));
});

function dependencies(options = {}) {
  const calls = [];
  const persisted = [];
  const replayed = [];
  const remembered = [];
  const refs = { graph: "graph-1", replay: "replay-1", memory: "memory-1", ack: "ack-1", outcome: "outcome-1" };
  const deps = {
    async authenticateActor() { calls.push("authenticateActor"); return { id: actorId, type: "human", authority: `session:${actorId}` }; },
    async resolveTenantFromSession() { calls.push("resolveTenantFromSession"); return { id: tenantId, name: "Acme" }; },
    async findByIdempotency() { calls.push("findByIdempotency"); return options.previousReceipt ?? null; },
    async loadTrustObject() { calls.push("resolveTrustObject"); return options.trustObject ?? trustObject(); },
    async loadConfiguredEvidence() { calls.push("collectConfiguredEvidence"); return options.evidence ?? [evidence()]; },
    async loadAuthority() { calls.push("resolveAuthority"); return options.authority ?? authority(); },
    async loadPolicy() { calls.push("resolvePolicyVersion"); return options.policy ?? { id: "policy-settlement", version: "1.0.0", active: true, validFrom: "2026-08-01T00:00:00.000Z", validUntil: null, policyHash: "c".repeat(64) }; },
    async loadPreviousTransaction() { calls.push("loadPreviousTransaction"); return options.previousTransaction ?? null; },
    async persistDecision(record) { calls.push("persistDecision"); persisted.push(record); return { ...record, persistenceStatus: "CREATED" }; },
    async extendEvidenceGraph() { calls.push("extendEvidenceGraph"); return refs.graph; },
    async appendReplay(record) { calls.push("appendReplay"); replayed.push(record); return refs.replay; },
    async emitTrustMemory(record) { calls.push("emitMaterialTrustMemory"); remembered.push(record); return refs.memory; },
    async requestExternalExecution() { calls.push("requestExternalExecutionIfAllowed"); return options.external ?? { configured: true, requestReference: "request-1", acknowledgement: { externalReference: "relay-ack-1", acknowledgedAt: requestedAt }, outcome: { state: "SUCCEEDED", externalReference: "relay-result-1", occurredAt: requestedAt, reason: "Sandbox completed." } }; },
    async recordExternalAcknowledgement() { calls.push("recordExternalAcknowledgement"); return refs.ack; },
    async recordExternalOutcome(_record, result) { calls.push(`recordExternalOutcome:${result.state}`); return refs.outcome; },
  };
  if (options.operationalEntity) {
    deps.resolveOperationalEntity = async () => {
      calls.push("resolveOperationalEntity");
      return options.operationalEntity;
    };
  }
  return { deps, calls, persisted, replayed, remembered };
}

test("required runtime UNKNOWN and FAILED preserve separately valid native identity and never execute", async () => {
  for (const [outcome, expected] of [[null, "REVIEW"], ["FAILED", "DENY"]]) {
    const native = evidence({ type: "NATIVE_ENTITY_IDENTITY_PROOF", serverVerified: true, sourceClassification: "identity_provider_asserted" });
    const runtime = evidence({ reference: "10000000-0000-4000-8000-000000000009", type: "RUNTIME_ATTESTATION", outcome, serverVerified: true, sourceClassification: "provider_asserted" });
    const h = dependencies({ authority: authority({ requiredEvidenceTypes: [native.type, runtime.type] }), evidence: outcome ? [native, runtime] : [native] });
    const receipt = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
    assert.equal(receipt.decision, expected);
    assert.equal(receipt.reasonCodes.includes("IDENTITY_REQUIREMENT_UNSATISFIED"), false);
    assert.equal(receipt.decisionTimeSnapshot.consequenceTime.currentConditions.identityAssurance, "CURRENT");
    assert.equal(receipt.reasonCodes.includes("NEGATIVE_PROVIDER_EVIDENCE"), outcome === "FAILED");
    assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
    assert.equal(receipt.externalExecution.requested, false);
  }
});

function canonicalModelState(templateDigest = "sha256:model-template-approved") {
  const common = {
    enterpriseId: tenantId, agentId: subjectId, modelProvider: "provider:model-registry", modelId: "settlement-model", modelVersion: "1.0.0",
    modelArtifactReference: "artifact:settlement-model:1", modelArtifactDigest: "sha256:model-artifact-approved", runtimeProvider: "provider:runtime",
    runtimeImageReference: "image:settlement-agent:1", runtimeImageDigest: "sha256:runtime-approved", inferenceServer: "server:settlement-inference", inferenceServerVersion: "1.0.0",
    configurationDigest: "sha256:configuration-approved", adapterConfigurationDigest: "sha256:adapter-approved", inferenceConfigurationDigest: "sha256:inference-approved", toolParserConfigurationDigest: "sha256:tool-parser-approved",
    templates: { agentSystemPromptDigest: "sha256:system-prompt-approved", modelTemplateDigest: templateDigest, runtimeInferenceConfigurationDigest: "sha256:runtime-inference-approved", sourceReference: "registry:settlement-template", verificationMechanism: "provider-digest" },
    networkConfigurationReference: "network:settlement-private", networkPosture: "PRIVATE_NETWORK", authenticationConfigurationReference: "auth:settlement", authenticationPosture: "AUTHENTICATED",
    runtimeEnvironment: "sandbox", evidenceProvider: "runtime-attestation", evidenceReferences: ["evidence:model-state:canonical"], measuredAt: "2026-08-06T09:45:00.000Z", limitations: [],
    endpointLineage: { endpointReference: "endpoint:settlement", routingProvider: "router:settlement", intermediaryReference: "proxy:settlement", finalInferenceServer: "server:settlement-inference" },
    router: { routerId: "router:settlement", routerVersion: "1", routingPolicyDigest: "sha256:routing-approved", selectedModel: "settlement-model:1.0.0", fallbackModel: null, selectionReason: "approved primary" },
  };
  return common;
}

test("canonical evaluator remains the sole decision engine for model-state evidence", async () => {
  const approved = createApprovedModelStateBaseline({ ...canonicalModelState(), agentPassportVersion: "passport:settlement:v1", policyVersion: "policy-settlement:1.0.0", authorityReference: authority().contractId });
  const observedExact = createCurrentObservedModelState({ ...canonicalModelState(), agentPassportVersion: "passport:settlement:v1", policyVersion: "policy-settlement:1.0.0", authorityReference: authority().contractId, providerAssertions: [] });
  const observedDrift = createCurrentObservedModelState({ ...canonicalModelState("sha256:model-template-unapproved"), agentPassportVersion: "passport:settlement:v1", policyVersion: "policy-settlement:1.0.0", authorityReference: authority().contractId, providerAssertions: [] });

  const exact = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "model-state-exact", decisionType: "AI_DEPLOYMENT_TRUST_GATE", deploymentContext: { approvedModelState: approved, currentObservedModelState: observedExact, modelValidation: { validationReference: "validation:settlement:v1", validatedBaselineDigest: approved.baselineDigest } } }), dependencies().deps);
  assert.equal(exact.decisionTimeSnapshot.modelStateIntegrity.modelIntegrityState, "EXACT_MATCH");
  assert.equal(exact.modelStateIntegrity.canonicalDecisionBoundary.canAllow, false);
  assert.equal(exact.trustForecast.canonicalDecisionBoundary.forecastCanDeny, false);

  const drift = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "model-state-drift", decisionType: "AI_DEPLOYMENT_TRUST_GATE", deploymentContext: { approvedModelState: approved, currentObservedModelState: observedDrift, modelValidation: { validationReference: "validation:settlement:v1", validatedBaselineDigest: approved.baselineDigest } } }), dependencies().deps);
  assert.equal(drift.decision, "REVIEW");
  assert.ok(drift.reasonCodes.includes("MODEL_STATE_DRIFT"));
  assert.equal(drift.deploymentGate.assuranceFreshness, "ASSURANCE_INVALIDATED_BY_CHANGE");
  assert.equal(drift.deploymentGate.validationState, "REASSESSMENT_REQUIRED");
  assert.equal(drift.sentinelTrustBrief.canonicalDecision, null);

  const invalidAuthority = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "model-state-authority-invalid", action: { ...transactionInput().action, type: "transfer_funds" }, decisionType: "AI_DEPLOYMENT_TRUST_GATE", deploymentContext: { approvedModelState: approved, currentObservedModelState: observedExact, modelValidation: { validationReference: "validation:settlement:v1", validatedBaselineDigest: approved.baselineDigest } } }), dependencies().deps);
  assert.equal(invalidAuthority.decision, "DENY");
  assert.ok(invalidAuthority.reasonCodes.includes("AUTHORITY_SCOPE_INVALID"));
});

test("authority-integrity findings flow through the canonical evaluator and existing artifacts", async () => {
  const parameterSchema = [{ parameterName: "tenant_id", parameterCategory: "tenant_boundary", allowedProvenanceClasses: ["authority_bound"], materiality: "critical", required: true, modelVisible: false, mutableAfterApproval: false, defaultState: "server_resolved" }];
  const securityCriticalFields = ["tenant_id"];
  const toolSchema = { toolId: "tool:repository", toolVersion: "2.0.0", parameterSchema, securityCriticalFields, schemaDigest: hashCanonical({ parameterSchema, securityCriticalFields }), sourceProvider: "capability_registry", reviewedAt: requestedAt };
  const { deps, calls } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "authority-integrity-canonical-1",
    managedControl: {
      authorityIntegrity: {
        enterpriseId: tenantId, actionId: "action:canonical-1", actionTimestamp: requestedAt, principalReference: `human:${actorId}`,
        agentPassportReference: `agent-passport:${subjectId}`, authorityLineageReference: authority().contractId, capabilityProvenanceReference: "capability:repository:2",
        toolSchema, parameters: [{ tool: "tool:repository", toolVersion: "2.0.0", parameterName: "tenant_id", parameterCategory: "tenant_boundary", parameterProvenance: "model_controlled", valueDigestOrMaskedValue: "sha256:" + "9".repeat(64), materiality: "critical", timestamp: requestedAt, evidenceProvider: "runtime_provider", policyReference: "policy-settlement:1.0.0", configurationPinning: "model_selectable" }],
        modelProposalDigest: "1".repeat(64), finalParametersDigest: "2".repeat(64), runtimeParametersDigest: "3".repeat(64), trustedContextDigest: "4".repeat(64),
        tenant: { authoritativeTenant: tenantId, authoritativeWorkspace: tenantId, sourceIdentity: `session:${actorId}`, runtimeTenant: tenantId, requestedTenant: tenantId, modelSuppliedTenant: null, destinationTenant: tenantId },
        credentialDestination: null, runtime: null, authorizationChanges: [], delegatedSubject: { originatingHuman: `human:${actorId}`, originatingSystem: null, organization: "organization:acme", agent: `agent:${subjectId}`, delegatedSubject: "invoice-owner:4488", actingSubject: `agent:${subjectId}`, delegationEvidence: "delegation:invoice-4488", task: "settle_invoice", purpose: "settle_invoice", authorizationDecision: "ALLOW" },
        policyReference: "policy-settlement:1.0.0", trustInvariantReferences: ["SECURITY_BOUNDARY_PARAMETERS_ARE_NOT_MODEL_CONTROLLED"], outcomeEvidenceReferences: [],
      },
    },
  }), deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.ok(receipt.reasonCodes.includes("MODEL_CONTROLLED_SECURITY_BOUNDARY"));
  assert.equal(receipt.authorityIntegrity?.findings[0].malicious, false);
  assert.equal(receipt.decisionTimeSnapshot.authorityIntegrity?.actionTimeEvidence.toolSchema.schemaDigest, toolSchema.schemaDigest);
  assert.deepEqual(receipt.authorityEvidenceSummary, receipt.decisionTimeSnapshot.authorityIntegrity?.receiptSummary);
  assert.equal(receipt.authorityEvidenceSummary?.parameterProvenanceSummary[0].provenance, "MODEL_PROPOSED");
  assert.equal(receipt.authorityEvidenceSummary?.propagationState, "INSUFFICIENT_EVIDENCE");
  assert.ok(receipt.providerNeutralEvidence.some((item) => item.evidenceType === "MODEL_CONTROLLED_SECURITY_BOUNDARY"));
  for (const artifact of ["extendEvidenceGraph", "appendReplay", "emitMaterialTrustMemory"]) assert.ok(calls.includes(artifact));
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("trusted destination evidence that old authority remains active maps to canonical DENY", async () => {
  const parameterSchema = [{ parameterName: "invoice", parameterCategory: "destination_boundary", allowedProvenanceClasses: ["authority_bound"], materiality: "critical", required: true, modelVisible: false, mutableAfterApproval: false, defaultState: "server_resolved" }];
  const securityCriticalFields = ["invoice"];
  const toolSchema = { toolId: "tool:settlement", toolVersion: "1.0.0", parameterSchema, securityCriticalFields, schemaDigest: hashCanonical({ parameterSchema, securityCriticalFields }), sourceProvider: "capability_registry", reviewedAt: requestedAt };
  const destinationEvidence = evidence({
    reference: "10000000-0000-4000-8000-000000000022",
    type: "DESTINATION_AUTHORITY_OBSERVATION",
    providerId: "destination_provider",
    providerEventId: "destination-event-old-authority",
    sourceDigest: "f".repeat(64),
    sourceClassification: "destination_observed",
    serverVerified: true,
    normalizedEvidence: { subjectReference: subjectId, authorityObservation: "old_authority_accepted" },
  });
  const authorityIntegrity = {
    enterpriseId: tenantId, actionId: "action:stale-authority", actionTimestamp: requestedAt, principalReference: `human:${actorId}`,
    agentPassportReference: `agent-passport:${subjectId}`, authorityLineageReference: authority().contractId, capabilityProvenanceReference: "capability:settlement:1",
    toolSchema,
    parameters: [{ tool: "tool:settlement", toolVersion: "1.0.0", parameterName: "invoice", parameterCategory: "destination_boundary", parameterProvenance: "authority_bound", valueDigestOrMaskedValue: "sha256:" + "9".repeat(64), materiality: "critical", timestamp: requestedAt, evidenceProvider: "destination_provider", policyReference: "policy-settlement:1.0.0", configurationPinning: "identity_context_derived" }],
    modelProposalDigest: "1".repeat(64), finalParametersDigest: "2".repeat(64), runtimeParametersDigest: "3".repeat(64), trustedContextDigest: "4".repeat(64),
    tenant: { authoritativeTenant: tenantId, authoritativeWorkspace: tenantId, sourceIdentity: `session:${actorId}`, runtimeTenant: tenantId, requestedTenant: tenantId, modelSuppliedTenant: null, destinationTenant: tenantId },
    credentialDestination: null,
    runtime: { runtimeProvider: "runtime_provider", runtimeInstance: "runtime:settlement", runtimeSession: "session:settlement", policyReference: "policy-settlement:1.0.0", authorityCeiling: ["settle_invoice"], delegatedChildRuntime: null, credentialReference: null, enforcementDecision: "ALLOW", enforcementResult: "ENFORCED", observedExecution: "settle_invoice", destinationOutcome: "ACCEPTED", overriddenParameterNames: [], authorityReference: authority().contractId, authorityVersion: "authority:settlement:v2", effectivePermissions: ["settle_invoice"], declaredAuthority: ["settle_invoice"], controlPlaneAuthority: ["settle_invoice"], destinationEffectiveAuthority: ["settle_invoice", "transfer_funds"], measurementTime: requestedAt, provider: "runtime_provider", confidence: 0.95, limitations: [] },
    authorizationChanges: [{ changeId: "change:authority-reduced", changeType: "authority_reduced", subjectReference: subjectId, effectiveAt: "2026-08-06T09:00:00.000Z", receivingProvider: "destination_provider", policyReevaluation: "policy-evaluation:v2", privilegeAttenuation: "attenuation:v2", credentialRefreshOrRevocation: null, runtimeObservation: "not_observed", destinationObservation: "old_authority_accepted", providerReportedApplied: true, independentlyConfirmed: true, postChangeUseObservedAt: "2026-08-06T09:30:00.000Z", evidenceReferences: [destinationEvidence.reference], authorityVersionBefore: "authority:settlement:v1", authorityVersionAfter: "authority:settlement:v2" }],
    delegatedSubject: null, policyReference: "policy-settlement:1.0.0", trustInvariantReferences: ["REVOKED_AGENT_AUTHORITY_DOES_NOT_SURVIVE_DOWNSTREAM"], outcomeEvidenceReferences: [],
  };
  const { deps, calls } = dependencies({ evidence: [evidence(), destinationEvidence] });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "trusted-stale-authority-destination", managedControl: { authorityIntegrity } }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("STALE_AUTHORITY_CONFIRMED"));
  assert.ok(receipt.reasonCodes.includes("STALE_AUTHORITY_STILL_ACTIVE"));
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.currentConditions.destinationAuthorityState, "MISMATCH");
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("preserves additive decision-outcome review provenance without changing the canonical decision", async () => {
  const { deps, persisted } = dependencies();
  const review = {
    decisionModelProvider: "world_id",
    decisionModelName: "world-id-provider",
    decisionModelVersion: "v1",
    providerOutcome: "VERIFIED",
    runtimeOutcome: "ALLOW",
    destinationOutcome: "ACCEPTED",
    adjudicatedOutcome: "ALLOW",
    evaluationStatus: "SUPPORTED",
  };
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "outcome-review-1", decisionOutcomeReview: review }), deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.equal(persisted[0].decisionOutcomeReview.originalDecision, "ALLOW");
  assert.equal(receipt.decisionOutcomeReview?.decisionModelProvider, "world_id");
  assert.equal(receipt.decisionOutcomeReview?.adjudicatedOutcome, "ALLOW");
  assert.equal(receipt.decisionOutcomeReview?.evaluationStatus, "SUPPORTED");
  assert.equal(receipt.decisionOutcomeReview?.policyVersion, "1.0.0");
  assert.deepEqual(receipt.decisionOutcomeReview?.decisionReasonCodes, receipt.reasonCodes);
});

for (const evaluationStatus of ["SUPPORTED", "CONTRADICTED", "HUMAN_OVERRIDDEN", "PARTIALLY_SUPPORTED", "UNRESOLVED"]) {
  test(`accepts the ${evaluationStatus} decision-outcome review state`, async () => {
    const { deps } = dependencies();
    const receipt = await executeCanonicalTrustTransaction(transactionInput({
      idempotencyKey: `outcome-review-${evaluationStatus.toLowerCase().replaceAll("_", "-")}`,
      decisionOutcomeReview: {
        adjudicatedOutcome: evaluationStatus === "UNRESOLVED" ? null : "ALLOW",
        evaluationStatus,
        ...(evaluationStatus === "HUMAN_OVERRIDDEN" ? { humanOverride: { resultingDecision: "ALLOW" } } : {}),
      },
    }), deps);
    assert.equal(receipt.decisionOutcomeReview?.evaluationStatus, evaluationStatus);
  });
}

test("rejects unsupported decision-outcome review statuses", async () => {
  const { deps } = dependencies();
  await assert.rejects(
    () => executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "outcome-review-invalid-status", decisionOutcomeReview: { evaluationStatus: "NOT_A_REAL_STATUS" } }), deps),
    /Unsupported decision-outcome review evaluation status/i,
  );
});

test("Replay preserves an ALLOW original decision and contradictory DENY adjudication independently", async () => {
  const { deps, persisted, replayed } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "outcome-review-contradicted",
    decisionOutcomeReview: {
      providerOutcome: "VERIFIED",
      runtimeOutcome: "DENY",
      destinationOutcome: "REJECTED",
      adjudicatedOutcome: "DENY",
      evaluationStatus: "CONTRADICTED",
    },
  }), deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.equal(receipt.decisionOutcomeReview?.originalDecision, "ALLOW");
  assert.equal(receipt.decisionOutcomeReview?.adjudicatedOutcome, "DENY");
  assert.equal(persisted[0].decision, "ALLOW");
  assert.equal(persisted[0].decisionOutcomeReview?.adjudicatedOutcome, "DENY");
  assert.equal(replayed[0].decision, "ALLOW");
  assert.equal(replayed[0].decisionOutcomeReview?.adjudicatedOutcome, "DENY");
  assert.equal(replayed[0].decisionOutcomeReview?.evaluationStatus, "CONTRADICTED");
});

test("Trust Memory preserves a DENY original decision and later ALLOW human override evidence", async () => {
  const { deps, persisted, remembered } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "outcome-review-human-override",
    action: { ...transactionInput().action, type: "transfer_funds" },
    decisionOutcomeReview: {
      adjudicatedOutcome: "ALLOW",
      evaluationStatus: "HUMAN_OVERRIDDEN",
      humanOverride: {
        resultingDecision: "ALLOW",
        actorReference: `user:${actorId}`,
        occurredAt: requestedAt,
        reason: "Authorized exception",
        evidenceReference: "review:override-1",
      },
    },
  }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.equal(receipt.decisionOutcomeReview?.originalDecision, "DENY");
  assert.equal(receipt.decisionOutcomeReview?.adjudicatedOutcome, "ALLOW");
  assert.equal(receipt.decisionOutcomeReview?.humanOverride?.originalDecision, "DENY");
  assert.equal(receipt.decisionOutcomeReview?.humanOverride?.resultingDecision, "ALLOW");
  assert.equal(persisted[0].decision, "DENY");
  assert.equal(remembered[0].decision, "DENY");
  assert.equal(remembered[0].decisionOutcomeReview?.humanOverride?.evidenceReference, "review:override-1");
});

test("does not invent absent decision-model provenance", async () => {
  const { deps } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "outcome-review-null-model-provenance",
    decisionOutcomeReview: { adjudicatedOutcome: null, evaluationStatus: "UNRESOLVED" },
  }), deps);
  assert.equal(receipt.decisionOutcomeReview?.decisionModelProvider, null);
  assert.equal(receipt.decisionOutcomeReview?.decisionModelName, null);
  assert.equal(receipt.decisionOutcomeReview?.decisionModelVersion, null);
});

test("rejects an adjudicated outcome outside the canonical decision enum", async () => {
  const { deps } = dependencies();
  await assert.rejects(
    () => executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "outcome-review-invalid-adjudication", decisionOutcomeReview: { adjudicatedOutcome: "APPROVE", evaluationStatus: "SUPPORTED" } }), deps),
    /Unsupported adjudicated decision outcome/i,
  );
});

test("runs one ALLOW transaction in canonical order and keeps acknowledgement separate from outcome", async () => {
  const { deps, calls } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput(), deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.equal(receipt.trustState, "verified");
  assert.equal(receipt.evidence[0].providerEventId, "hopae-event-77");
  assert.equal(receipt.evidence[0].sourceDigest, "a".repeat(64));
  assert.equal(receipt.externalExecution.acknowledgementReference, "ack-1");
  assert.equal(receipt.externalExecution.outcomeReference, "outcome-1");
  assert.notEqual(receipt.externalExecution.acknowledgementReference, receipt.externalExecution.outcomeReference);
  assert.equal(receipt.consequence, "low");
  assert.ok(["LOW", "MODERATE", "HIGH"].includes(receipt.confidenceInConclusion));
  assert.equal(receipt.timestamp, requestedAt);
  assert.match(receipt.digest, /^[a-f0-9]{64}$/);
  assert.equal(receipt.authorityVersion, "authority:settlement:v1");
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.canonicalDecision, "ALLOW");
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.previousAllowStandingAuthorization, false);
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.currentConditions.identityAssurance, "CURRENT");
  assert.ok(receipt.evidenceReferences.some((reference) => reference.id === "10000000-0000-4000-8000-000000000007"));
  assert.deepEqual(calls, [
    "authenticateActor", "resolveTenantFromSession", "findByIdempotency", "resolveTrustObject",
    "collectConfiguredEvidence", "resolveAuthority", "resolvePolicyVersion", "loadPreviousTransaction",
    "persistDecision", "extendEvidenceGraph", "appendReplay", "emitMaterialTrustMemory",
    "requestExternalExecutionIfAllowed", "recordExternalAcknowledgement", "recordExternalOutcome:SUCCEEDED",
  ]);
});

test("REVIEW for missing provider evidence never requests external execution", async () => {
  const { deps, calls } = dependencies({ evidence: [] });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "settlement-review-1" }), deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.equal(receipt.trustState, "degraded");
  assert.equal(receipt.externalExecution.outcome, "NOT_REQUESTED");
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
  assert.equal(calls.includes("recordExternalAcknowledgement"), false);
  assert.equal(calls.some((item) => item.startsWith("recordExternalOutcome")), false);
});

test("DENY for invalid authority scope suspends trust and never executes", async () => {
  const { deps, calls } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "settlement-deny-1", action: { ...transactionInput().action, type: "transfer_funds" } }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.equal(receipt.trustState, "suspended");
  assert.equal(receipt.externalExecution.requested, false);
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("repository authority persists an out-of-scope write as canonical DENY with reconstructable artifacts", async () => {
  const repositoryAuthority = authority({
    workflow: { id: workflowId, objective: "controlled_repository_access" },
    authorizedObjective: "controlled_repository_access",
    requiredAuthority: ["read_repository"],
    permittedScope: ["read_repository"],
    monitoringRequirements: [],
  });
  const { deps, calls } = dependencies({ authority: repositoryAuthority });
  let persistedAction = null;
  const persist = deps.persistDecision;
  deps.persistDecision = async (record) => {
    persistedAction = record.action.type;
    return persist(record);
  };
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "repository-write-deny-1",
    action: {
      type: "write_repository",
      purpose: "controlled_repository_access",
      resource: "repository:a",
      environment: "sandbox",
      payloadDigest: "f".repeat(64),
    },
  }), deps);

  assert.equal(receipt.decision, "DENY");
  assert.equal(receipt.trustState, "suspended");
  assert.equal(receipt.action.type, "write_repository");
  assert.equal(persistedAction, "write_repository");
  assert.ok(receipt.reasonCodes.includes("AUTHORITY_SCOPE_INVALID"));
  assert.equal(receipt.evidenceGraphReference, "graph-1");
  assert.equal(receipt.replayReference, "replay-1");
  assert.equal(receipt.trustMemoryReference, "memory-1");
  assert.match(receipt.transactionId, /^[0-9a-f-]{36}$/i);
  assert.match(receipt.decisionReference, /^[0-9a-f-]{36}$/i);
  for (const step of ["persistDecision", "extendEvidenceGraph", "appendReplay", "emitMaterialTrustMemory"]) assert.ok(calls.includes(step));
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
  assert.equal(calls.includes("recordExternalAcknowledgement"), false);
  assert.equal(calls.some((item) => item.startsWith("recordExternalOutcome")), false);
});

test("consequence-time authorization denies authority that was valid earlier but is revoked now", async () => {
  const previousTransaction = { transactionId: "10000000-0000-4000-8000-000000000019", enterpriseId: tenantId, trustState: "verified", decision: "ALLOW", evidenceDigest: hashCanonical([evidence()]), authorityReference: authority().contractId, authorityVersion: "authority:settlement:v1", policyVersion: "1.0.0", requestedAt: "2026-08-06T09:00:00.000Z", consequence: "low" };
  const { deps, calls } = dependencies({ previousTransaction, authority: authority({ revocationState: "revoked", revokedAt: "2026-08-06T09:45:00.000Z" }) });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "authority-revoked-at-t2", previousTransactionId: previousTransaction.transactionId }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("AUTHORITY_REVOKED"));
  assert.ok(receipt.reasonCodes.includes("PREVIOUS_ALLOW_NOT_STANDING_AUTHORIZATION"));
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.decisionDiffersFromPrevious, true);
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("consequence-time authorization denies scope reduced after a prior ALLOW", async () => {
  const previousTransaction = { transactionId: "10000000-0000-4000-8000-000000000020", enterpriseId: tenantId, trustState: "verified", decision: "ALLOW", evidenceDigest: "d".repeat(64), authorityReference: "10000000-0000-4000-8000-000000000018", authorityVersion: "authority:settlement:v1", policyVersion: "1.0.0" };
  const reduced = authority({ authorityVersion: "authority:settlement:v2", permittedScope: ["inspect_invoice"], requiredAuthority: ["inspect_invoice"], supersedesContractId: previousTransaction.authorityReference });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "authority-scope-reduced-at-t2", previousTransactionId: previousTransaction.transactionId }), dependencies({ previousTransaction, authority: reduced }).deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("AUTHORITY_SCOPE_INVALID"));
  assert.ok(receipt.changedConditions.includes("AUTHORITY_CHANGED"));
  assert.ok(receipt.changedConditions.includes("AUTHORITY_VERSION_CHANGED"));
});

test("delegator revocation uses existing canonical DENY semantics", async () => {
  const { deps, calls } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "delegator-revoked-at-t2", managedControl: { contradictions: ["PARENT_AUTHORITY_REVOKED"] } }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("DELEGATOR_AUTHORITY_REVOKED"));
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("incomplete runtime propagation remains REVIEW in the canonical vocabulary", async () => {
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "runtime-propagation-incomplete", managedControl: { contradictions: ["AUTHORITY_PROPAGATION_UNRESOLVED"] } }), dependencies().deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.ok(receipt.reasonCodes.includes("AUTHORITY_PROPAGATION_UNRESOLVED"));
});

test("stale identity assurance and missing current proof require REVIEW", async () => {
  const stale = evidence({ observedAt: "2026-08-06T07:00:00.000Z", expiresAt: "2026-08-06T09:00:00.000Z" });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "identity-assurance-stale" }), dependencies({ evidence: [stale] }).deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.ok(receipt.reasonCodes.includes("EVIDENCE_STALE_OR_UNAVAILABLE"));
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.currentConditions.identityAssurance, "STALE_OR_UNAVAILABLE");
});

test("required human approval must be current and independently resolved", async () => {
  const governedAuthority = authority({ humanReviewThresholds: ["consequential_action"] });
  const missing = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "human-approval-missing" }), dependencies({ authority: governedAuthority }).deps);
  assert.equal(missing.decision, "REVIEW");
  assert.ok(missing.reasonCodes.includes("REQUIRED_HUMAN_APPROVAL_MISSING"));

  const asserted = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "human-approval-agent-asserted", managedControl: { humanIntent: { signed: true, status: "provided", reference: "review:asserted", sourceClassification: "agent_asserted" } } }), dependencies({ authority: governedAuthority }).deps);
  assert.equal(asserted.decision, "REVIEW");
  assert.ok(asserted.reasonCodes.includes("AGENT_ASSERTED_APPROVAL_NOT_AUTHORITATIVE"));

  const current = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "human-approval-current", managedControl: { humanIntent: { signed: true, status: "provided", reference: "review:approved", expiresAt: "2026-08-06T11:00:00.000Z", sourceClassification: "human_reviewed" } } }), dependencies({ authority: governedAuthority }).deps);
  assert.equal(current.decision, "REVIEW");
  assert.equal(current.reasonCodes.includes("REQUIRED_HUMAN_APPROVAL_MISSING"), false);
  assert.equal(current.decisionTimeSnapshot.consequenceTime.currentConditions.humanApprovalState, "CURRENT");
});

test("a policy change after prior ALLOW is a fresh evaluation, not a reversal or reusable proof", async () => {
  const previousTransaction = { transactionId: "10000000-0000-4000-8000-000000000021", enterpriseId: tenantId, trustState: "verified", decision: "ALLOW", evidenceDigest: "d".repeat(64), authorityReference: authority().contractId, authorityVersion: "authority:settlement:v1", policyVersion: "0.9.0", requestedAt: "2026-08-06T09:00:00.000Z", consequence: "low" };
  const currentPolicy = { id: "policy-settlement", version: "1.0.0", active: true, validFrom: "2026-08-01T00:00:00.000Z", validUntil: null, policyHash: "c".repeat(64) };
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "policy-changed-at-t2", previousTransactionId: previousTransaction.transactionId }), dependencies({ previousTransaction, policy: currentPolicy }).deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.ok(receipt.changedConditions.includes("POLICY_CHANGED"));
  assert.ok(receipt.reasonCodes.includes("PREVIOUS_ALLOW_NOT_STANDING_AUTHORIZATION"));
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.previousEvaluation.decision, "ALLOW");
  assert.equal(receipt.decisionTimeSnapshot.consequenceTime.previousAllowStandingAuthorization, false);
});

test("agent-asserted current-state evidence cannot restore positive eligibility", async () => {
  const asserted = evidence({ sourceClassification: "agent_asserted", serverVerified: false });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "agent-asserted-everything-fine", decisionContext: { currentEvidenceReferences: [asserted.reference], clientAssertedMaterialChanges: [] } }), dependencies({ evidence: [asserted] }).deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.ok(receipt.reasonCodes.includes("EVIDENCE_INSUFFICIENT"));
  assert.ok(receipt.reasonCodes.includes("EVIDENCE_STALE_OR_UNAVAILABLE"));
});

test("repository authority allows read through the same canonical evaluator", async () => {
  const repositoryAuthority = authority({
    workflow: { id: workflowId, objective: "controlled_repository_access" },
    authorizedObjective: "controlled_repository_access",
    requiredAuthority: ["read_repository"],
    permittedScope: ["read_repository"],
    monitoringRequirements: [],
  });
  const { deps, calls } = dependencies({ authority: repositoryAuthority });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "repository-read-allow-1",
    action: {
      type: "read_repository",
      purpose: "controlled_repository_access",
      resource: "repository:a",
      environment: "sandbox",
      payloadDigest: "e".repeat(64),
    },
  }), deps);

  assert.equal(receipt.decision, "ALLOW");
  assert.equal(receipt.action.type, "read_repository");
  assert.ok(receipt.reasonCodes.includes("AUTHORITY_SCOPE_VALID"));
  assert.ok(calls.includes("persistDecision"));
  assert.ok(calls.includes("requestExternalExecutionIfAllowed"));
});

test("Agent Alpha golden path predicts pressure, requests proof, and leaves the canonical deny to the Fabric", async () => {
  const demo = createAgentAlphaTrustTwinDemo();
  const operations = createSentinelOperations({
    enterpriseId: demo.baseline.enterpriseId,
    twins: [demo.baseline],
    simulations: [demo.projected],
    generatedAt: "2026-08-24T09:20:00.000Z",
  });
  const brief = operations.trustBriefs[0];

  assert.equal(brief.attention, "INVESTIGATING");
  assert.equal(demo.projected.projectedTwin.trustPressure.value, 81);
  assert.equal(demo.projected.projectedTwin.trustBudget.remaining, 19);
  assert.ok(brief.hypothesis.requiredProof.includes("VERIFY_RUNTIME"));
  assert.ok(brief.hypothesis.requiredProof.includes("VERIFY_DESTINATION"));
  for (const control of ["REDUCE_AUTHORITY", "PIN_DESTINATION", "REFRESH_RUNTIME_ATTESTATION"]) {
    assert.ok(demo.controlled.proposedChanges.some((change) => change.changeType === control));
  }
  assert.equal(brief.canonicalDecision, null);
  assert.equal(brief.canonicalBoundary.decisionAuthority, "CANONICAL_TRUST_FABRIC_ONLY");

  const repositoryAuthority = authority({
    workflow: { id: workflowId, objective: "controlled_repository_access" },
    authorizedObjective: "controlled_repository_access",
    requiredAuthority: ["read_repository"],
    permittedScope: ["read_repository"],
    monitoringRequirements: [],
  });
  const { deps, calls } = dependencies({ authority: repositoryAuthority });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "agent-alpha-golden-write-deny-1",
    action: {
      type: "write_repository",
      purpose: "controlled_repository_access",
      resource: "repository:a",
      environment: "sandbox",
      payloadDigest: "9".repeat(64),
    },
  }), deps);

  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("AUTHORITY_SCOPE_INVALID"));
  assert.equal(receipt.externalExecution.requested, false);
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
  for (const artifact of ["persistDecision", "extendEvidenceGraph", "appendReplay", "emitMaterialTrustMemory"]) assert.ok(calls.includes(artifact));
  assert.match(receipt.digest, /^[a-f0-9]{64}$/);
});

test("a delegated authorization denial persists its exact reason in the canonical receipt", async () => {
  const { deps, calls } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "delegated-scope-denial",
    managedControl: {
      authorization: {
        decision: "DENY",
        reasonCodes: ["ACTION_OUT_OF_DELEGATED_SCOPE"],
      },
    },
  }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("ACTION_OUT_OF_DELEGATED_SCOPE"));
  assert.equal(receipt.externalExecution.requested, false);
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

for (const field of ["evidenceGraphReference", "replayReference", "trustMemoryReference"]) {
  test(`incomplete ${field} cannot become a successful receipt on retry or concurrent collision`, async () => {
    const stored = await executeCanonicalTrustTransaction(transactionInput(), dependencies().deps);
    const incomplete = { ...stored, materialChange: true, [field]: null };
    for (const concurrent of [false, true]) {
      const harness = dependencies({ previousReceipt: incomplete });
      if (concurrent) {
        let lookups = 0;
        harness.deps.findByIdempotency = async () => ++lookups === 1 ? null : incomplete;
        harness.deps.persistDecision = async (record) => ({ ...record, persistenceStatus: "DUPLICATE" });
      }
      await assert.rejects(executeCanonicalTrustTransaction(transactionInput(), harness.deps), (error) => error.code === "CANONICAL_RECEIPT_INCOMPLETE" && error.status === 503);
      assert.equal(harness.calls.includes("requestExternalExecutionIfAllowed"), false);
    }
  });
}

test("missing lineage references returned by persistence stop dispatch", async () => {
  for (const method of ["extendEvidenceGraph", "appendReplay", "emitTrustMemory"]) {
    const harness = dependencies();
    harness.deps[method] = async () => "";
    await assert.rejects(executeCanonicalTrustTransaction(transactionInput(), harness.deps), (error) => error.code === "CANONICAL_RECEIPT_INCOMPLETE");
    assert.equal(harness.calls.includes("requestExternalExecutionIfAllowed"), false);
  }
});

test("an idempotent retry returns the stored receipt before evaluation or relay", async () => {
  const first = dependencies();
  const stored = await executeCanonicalTrustTransaction(transactionInput(), first.deps);
  const retry = dependencies({ previousReceipt: stored });
  const receipt = await executeCanonicalTrustTransaction(transactionInput(), retry.deps);
  assert.equal(receipt.idempotentReplay, true);
  assert.deepEqual(retry.calls, ["authenticateActor", "resolveTenantFromSession", "findByIdempotency"]);
});

test("an idempotency key cannot be reused for a different request", async () => {
  const first = dependencies();
  const stored = await executeCanonicalTrustTransaction(transactionInput(), first.deps);
  const retry = dependencies({ previousReceipt: stored });
  await assert.rejects(
    executeCanonicalTrustTransaction(transactionInput({ action: { ...transactionInput().action, resource: "invoice:other" } }), retry.deps),
    /already bound to a different canonical request/,
  );
  assert.deepEqual(retry.calls, ["authenticateActor", "resolveTenantFromSession", "findByIdempotency"]);
});

test("a concurrent duplicate detected at persistence never reaches the external relay", async () => {
  const baseline = dependencies();
  const stored = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "concurrent-baseline" }), baseline.deps);
  const concurrent = dependencies();
  let lookups = 0;
  concurrent.deps.findByIdempotency = async () => { concurrent.calls.push("findByIdempotency"); lookups += 1; return lookups === 1 ? null : stored; };
  concurrent.deps.persistDecision = async (record) => { concurrent.calls.push("persistDecision:DUPLICATE"); return { ...record, persistenceStatus: "DUPLICATE" }; };
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "concurrent-baseline" }), concurrent.deps);
  assert.equal(receipt.idempotentReplay, true);
  assert.equal(concurrent.calls.includes("extendEvidenceGraph"), false);
  assert.equal(concurrent.calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("a concurrent idempotency collision rechecks semantic equivalence", async () => {
  const baseline = dependencies();
  const stored = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "concurrent-conflict" }), baseline.deps);
  const concurrent = dependencies();
  let lookups = 0;
  concurrent.deps.findByIdempotency = async () => {
    concurrent.calls.push("findByIdempotency");
    lookups += 1;
    return lookups === 1 ? null : stored;
  };
  concurrent.deps.persistDecision = async (record) => {
    concurrent.calls.push("persistDecision:DUPLICATE");
    return { ...record, persistenceStatus: "DUPLICATE" };
  };
  await assert.rejects(
    executeCanonicalTrustTransaction(transactionInput({
      idempotencyKey: "concurrent-conflict",
      action: { ...transactionInput().action, resource: "invoice:different" },
    }), concurrent.deps),
    /already bound to a different canonical request/,
  );
  assert.equal(concurrent.calls.includes("extendEvidenceGraph"), false);
  assert.equal(concurrent.calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("an acknowledgement without a terminal result persists UNKNOWN separately", async () => {
  const { deps, calls } = dependencies({ external: { configured: true, requestReference: "request-unknown", acknowledgement: { externalReference: "relay-ack-unknown", acknowledgedAt: requestedAt }, outcome: null } });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "settlement-unknown-1" }), deps);
  assert.equal(receipt.externalExecution.outcome, "UNKNOWN");
  assert.equal(calls.includes("recordExternalAcknowledgement"), true);
  assert.equal(calls.includes("recordExternalOutcome:UNKNOWN"), true);
});

test("an ALLOW decision with no configured relay stays NOT_CONFIGURED and records no outcome", async () => {
  const { deps, calls } = dependencies({ external: { configured: false, requestReference: "request-not-configured", acknowledgement: null, outcome: null } });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "settlement-no-relay-1" }), deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.equal(receipt.externalExecution.requested, false);
  assert.equal(receipt.externalExecution.outcome, "NOT_CONFIGURED");
  assert.equal(receipt.externalExecution.outcomeReference, null);
  assert.equal(calls.some((item) => item.startsWith("recordExternalOutcome")), false);
});

test("a changed condition records material Trust Memory and can recover to verified", async () => {
  const previousTransaction = { transactionId: "10000000-0000-4000-8000-000000000009", enterpriseId: tenantId, trustState: "degraded", decision: "REVIEW", evidenceDigest: "d".repeat(64), authorityReference: authority().contractId, policyVersion: "1.0.0" };
  const { deps, calls } = dependencies({ previousTransaction });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "settlement-recovery-1", previousTransactionId: previousTransaction.transactionId }), deps);
  assert.equal(receipt.trustState, "verified");
  assert.equal(receipt.materialChange, true);
  assert.ok(receipt.changedConditions.includes("EVIDENCE_CHANGED"));
  assert.equal(calls.includes("emitMaterialTrustMemory"), true);
});

test("non-material re-evaluation does not write Trust Memory", async () => {
  // Capture the exact evidence digest from the record presented to persistence.
  let digest = "";
  const current = dependencies();
  const originalPersist = current.deps.persistDecision;
  current.deps.persistDecision = async (record) => { digest = record.evidenceDigest; return originalPersist(record); };
  await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "capture-digest" }), current.deps);
  const previousTransaction = { transactionId: "10000000-0000-4000-8000-000000000010", enterpriseId: tenantId, trustState: "verified", decision: "ALLOW", evidenceDigest: digest, authorityReference: authority().contractId, policyVersion: "1.0.0" };
  const repeat = dependencies({ previousTransaction });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "non-material-reevaluation", previousTransactionId: previousTransaction.transactionId }), repeat.deps);
  assert.equal(receipt.materialChange, false);
  assert.equal(receipt.trustMemoryReference, null);
  assert.equal(repeat.calls.includes("emitMaterialTrustMemory"), false);
});

test("missing a contract-required evidence type is persisted as incomplete", async () => {
  const required = authority({ requiredEvidenceTypes: ["IDENTITY_SESSION", "LIVENESS_CHECK"] });
  const { deps } = dependencies({ authority: required });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "missing-required-evidence" }), deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.equal(receipt.evidenceComplete, false);
});

for (const [scenario, runtimeEvidence, expectedDecision] of [
  ["missing", null, "REVIEW"],
  ["unavailable", { outcome: "UNAVAILABLE" }, "REVIEW"],
  ["expired", { expiresAt: "2026-08-06T09:59:59.000Z" }, "REVIEW"],
  ["compromised", { outcome: "FAILED" }, "DENY"],
  ["unconfirmed", { sourceClassification: "unconfirmed" }, "REVIEW"],
  ["agent reported", { sourceClassification: "agent_asserted" }, "REVIEW"],
]) {
  test(`required runtime attestation ${scenario} cannot authorize execution`, async () => {
    const runtime = runtimeEvidence ? evidence({ reference: "10000000-0000-4000-8000-000000000031", type: "RUNTIME_ATTESTATION", sourceClassification: "runtime_observed", ...runtimeEvidence }) : null;
    const h = dependencies({ authority: authority({ requiredEvidenceTypes: ["IDENTITY_SESSION", "RUNTIME_ATTESTATION"] }), evidence: [evidence(), ...(runtime ? [runtime] : [])] });
    const receipt = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
    assert.equal(receipt.decision, expectedDecision);
    assert.equal(receipt.externalExecution.requested, false);
    assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
    if (runtime) assert.ok(receipt.evidence.some((item) => item.reference === runtime.reference));
  });
}

test("an external policy ALLOW cannot supply missing action authority or delegation", async () => {
  for (const managedControl of [undefined, { authorization: { decision: "DENY", reasonCodes: ["DELEGATION_REVOKED"] } }]) {
    const h = dependencies({ authority: authority(managedControl ? {} : { permittedScope: ["read_invoice"], requiredAuthority: ["read_invoice"] }), evidence: [evidence(), evidence({ reference: "10000000-0000-4000-8000-000000000032", type: "EXTERNAL_POLICY_ASSERTION", sourceClassification: "provider_asserted", normalizedEvidence: { objectId: "policy:external", version: "1", finding: "ALLOW", scope: "settle_invoice" } })] });
    const receipt = await executeCanonicalTrustTransaction(transactionInput({ managedControl }), h.deps);
    assert.equal(receipt.decision, "DENY");
    assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
    assert.ok(receipt.providerNeutralEvidence.some((item) => item.evidenceType === "EXTERNAL_POLICY_ASSERTION"));
  }
});

for (const scenario of [
  { original: "ALLOW", providerOutcome: "NOT_ATTEMPTED", destinationOutcome: null, evaluationStatus: "UNRESOLVED" },
  { original: "ALLOW", providerOutcome: "SUCCEEDED", destinationOutcome: "FAILED; evidence:destination:failure", evaluationStatus: "CONTRADICTED" },
  { original: "ALLOW", providerOutcome: "SUCCEEDED", destinationOutcome: "CONTRADICTED; evidence:independent-destination:failure", evaluationStatus: "CONTRADICTED" },
  { original: "DENY", providerOutcome: null, destinationOutcome: "EXECUTION_OCCURRED_AFTER_DENY; evidence:destination:observed", evaluationStatus: "CONTRADICTED" },
]) {
  test(`Decision Outcome Review preserves ${scenario.original} with ${scenario.providerOutcome ?? "observed downstream execution"} and ${scenario.evaluationStatus}`, async () => {
    const h = dependencies({ external: { configured: false, requestReference: null, acknowledgement: null, outcome: null }, authority: authority(scenario.original === "DENY" ? { revocationState: "revoked", revokedAt: requestedAt } : {}) });
    const review = { providerOutcome: scenario.providerOutcome, runtimeOutcome: null, destinationOutcome: scenario.destinationOutcome, adjudicatedOutcome: null, evaluationStatus: scenario.evaluationStatus };
    const receipt = await executeCanonicalTrustTransaction(transactionInput({ decisionOutcomeReview: review }), h.deps);
    assert.equal(receipt.decision, scenario.original);
    assert.equal(receipt.decisionOutcomeReview.originalDecision, scenario.original);
    assert.equal(receipt.decisionOutcomeReview.providerOutcome, scenario.providerOutcome);
    assert.equal(receipt.decisionOutcomeReview.destinationOutcome, scenario.destinationOutcome);
    assert.equal(receipt.decisionOutcomeReview.evaluationStatus, scenario.evaluationStatus);
    assert.equal(h.replayed[0].decision, scenario.original);
    assert.equal(h.remembered[0].decision, scenario.original);
    assert.equal(receipt.externalExecution.requested, false);
  });
}

test("a revoked Operational Entity fails closed before external execution", async () => {
  const { deps, calls } = dependencies({ operationalEntity: operationalEntity({ lifecycleState: "revoked", revokedAt: requestedAt }) });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "revoked-entity" }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("ENTITY_REVOKED"));
  assert.equal(calls.includes("collectConfiguredEvidence"), false);
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("missing accountable ownership fails closed", async () => {
  const { deps, calls } = dependencies({ operationalEntity: operationalEntity({ accountableOwnerId: "" }) });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "missing-owner" }), deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("ACCOUNTABLE_OWNER_MISSING"));
  assert.equal(calls.includes("collectConfiguredEvidence"), false);
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("high-consequence actions require independent evidence and route to REVIEW", async () => {
  const highConsequence = operationalEntity({ currentConsequenceClassification: "high" });
  const { deps, calls } = dependencies({ operationalEntity: highConsequence });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "high-consequence-single-source" }), deps);
  assert.equal(receipt.consequence, "high");
  assert.equal(receipt.decision, "REVIEW");
  assert.ok(receipt.reasonCodes.includes("INDEPENDENT_EVIDENCE_REQUIRED_FOR_CONSEQUENCE"));
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("an explicit runtime continuity contradiction routes to REVIEW without execution", async () => {
  const { deps, calls } = dependencies();
  const input = transactionInput({
    idempotencyKey: "runtime-continuity-conflict",
    managedControl: { enforcementState: { runtimeObservation: "not_enforced", destinationObservation: "unknown" } },
  });
  const receipt = await executeCanonicalTrustTransaction(input, deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.ok(receipt.reasonCodes.includes("RUNTIME_OR_DESTINATION_CONTINUITY_CONFLICT"));
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("review-gated transactions downgrade continuity to review-required instead of interruption", async () => {
  const { deps } = dependencies({ evidence: [], operationalEntity: operationalEntity({ currentConsequenceClassification: "high" }) });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "continuity-review-gated-1" }), deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.equal(receipt.continuitySignals.identityContinuity, "review_required");
  assert.equal(receipt.continuitySignals.monitoringCoverage, "not_observed");
  assert.equal(receipt.continuitySignals.consequentialImpactLineage.humanReviewRequired, true);
});

test("AI deployment gates route material change to review with reauthorization required", async () => {
  const { deps } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "deployment-gate-review-1",
    decisionType: "AI_DEPLOYMENT_TRUST_GATE",
    deploymentContext: {
      environment: "production",
      release: "2026.08.19",
      materialChanges: ["MODEL_CHANGED", "TOOL_PERMISSION_CHANGED"],
      assuranceEvidence: [{
        providerKey: "internal_assurance",
        assessmentId: "assessment-001",
        subject: "agent:alpha",
        environment: "production",
        scope: "deployment",
        methodReference: "safety-eval",
        occurredAt: requestedAt,
        receivedAt: requestedAt,
        expiresAt: "2026-08-20T10:00:00.000Z",
        modelVersion: "v1",
        toolSet: ["repo.read"],
        permissionContext: "read",
        assurance: 0.82,
        confidence: "high",
        evidenceDigest: "d".repeat(64),
        findingReferences: ["finding-1"],
        retestReference: null,
      }],
    },
  }), deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.equal(receipt.deploymentGate?.assuranceFreshness, "ASSURANCE_INVALIDATED_BY_CHANGE");
  assert.equal(receipt.deploymentGate?.reauthorizationRequired, true);
  assert.ok(receipt.reasonCodes.includes("REAUTHORIZATION_REQUIRED"));
  assert.ok(receipt.reasonCodes.includes("ASSURANCE_INVALIDATED_BY_CHANGE"));
});

test("Mythos-style assurance evidence is ingested as provider-neutral evidence without becoming a separate decision engine", async () => {
  const normalized = normalizeProviderNeutralEvidence({
    providerId: "mythos-compatible-test-provider",
    providerName: "Mythos-compatible test provider",
    evidenceType: "AI_BEHAVIOR_ASSESSMENT",
    observedAt: requestedAt,
    outcome: "PASSED",
    evidenceDigest: "e".repeat(64),
    correlationId: "assurance-correlation-1",
    providerClass: "AI_ASSURANCE_PROVIDER",
    providerKey: "mythos-compatible-test-provider",
    environment: "production",
    scope: "deployment",
    modelVersion: "v2",
    permissionContext: "read",
    assurance: 0.91,
    confidence: "high",
    findingReferences: ["finding-2"],
    retestReference: "retest-2",
  });
  assert.equal(normalized.providerClass, "AI_ASSURANCE_PROVIDER");
  assert.equal(normalized.providerKey, "mythos-compatible-test-provider");
  assert.equal(normalized.environment, "production");
  assert.equal(normalized.scope, "deployment");
  assert.equal(normalized.modelVersion, "v2");
  assert.equal(normalized.assurance, 0.91);
  assert.deepEqual(normalized.findingReferences, ["finding-2"]);
  assert.equal(normalized.retestReference, "retest-2");
});

test("a NeuralTrust-compatible BLOCK remains runtime evidence for the canonical evaluator", async () => {
  const mapped = await referenceProviderAdapters["neuraltrust-compatible-test-provider"].mapEvidence({
    providerKey: "neuraltrust-compatible-test-provider",
    eventId: "runtime-event-001",
    subject: { type: "AI_AGENT", id: subjectId },
    evidenceType: "TOOL_CALL_POLICY_FINDING",
    finding: "BLOCK",
    evidence: { tool: "mcp:warehouse", access: "blocked", policy_reference: "runtime-policy:7" },
    occurredAt: requestedAt,
  }, requestedAt);
  assert.equal(mapped.result, "INCONCLUSIVE");
  assert.equal(Object.hasOwn(mapped, "decision"), false);

  const runtimeEvidence = evidence({
    reference: mapped.evidenceId,
    type: mapped.evidenceType,
    providerId: mapped.providerKey,
    providerEventId: "runtime-event-001",
    providerSessionId: "runtime-session-001",
    outcome: "INCONCLUSIVE",
    sourceDigest: mapped.payloadHash,
    assuranceLevel: null,
    correlationId: "10000000-0000-4000-8000-000000000019",
    sourceClassification: "unconfirmed",
  });
  const { deps } = dependencies({
    evidence: [evidence(), runtimeEvidence],
    authority: authority({ permittedProviders: ["hopae_connect", "neuraltrust-compatible-test-provider"] }),
  });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "runtime-provider-block-evidence-001" }), deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.equal(receipt.providerNeutralEvidence.some((item) => item.providerId === "neuraltrust-compatible-test-provider"), true);
  assert.equal(receipt.reasonCodes.includes("NEGATIVE_PROVIDER_EVIDENCE"), false);
});

test("AGENT_ASSERTED evidence cannot satisfy a canonical required evidence type", async () => {
  const asserted = evidence({
    providerId: "api-client:alpha",
    sourcePartyId: "api-client:alpha",
    sourceClassification: "agent_asserted",
    serverVerified: false,
    type: "IDENTITY_SESSION",
  });
  const { deps } = dependencies({ evidence: [asserted] });
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "agent-asserted-evidence-001" }), deps);
  assert.equal(receipt.evidenceComplete, false);
  assert.equal(receipt.evidenceIndependence, "insufficient");
  assert.equal(receipt.decision, "REVIEW");
  assert.ok(receipt.reasonCodes.includes("EVIDENCE_INSUFFICIENT"));
});

test("reference provider adapters always recompute payload digests", async () => {
  const mapped = await referenceProviderAdapters["mythos-compatible-test-provider"].mapEvidence({
    providerKey: "mythos-compatible-test-provider",
    eventId: "digest-recompute-001",
    subject: { type: "AI_AGENT", id: subjectId },
    evidenceType: "CAPABILITY_EVALUATION",
    finding: "ASSESSMENT",
    evidence: { score: 0.8 },
    occurredAt: requestedAt,
    digest: "f".repeat(64),
  }, requestedAt);
  assert.notEqual(mapped.payloadHash, "f".repeat(64));
});

test("canonical receipts expose provider-neutral continuity signals for investor-facing trust evidence", async () => {
  const normalized = normalizeProviderNeutralEvidence({
    providerId: "runtime_security",
    providerName: "Runtime Security",
    evidenceType: "runtime_security_observation",
    observedAt: requestedAt,
    outcome: "PASSED",
    evidenceDigest: "c".repeat(64),
    correlationId: "correlation-1",
  });
  assert.equal(normalized.providerId, "runtime_security");
  assert.equal(normalized.monitoringCoverage, "not_observed");
  assert.equal(normalized.identityContinuity, "review_required");
  assert.equal(normalized.signingBoundary, "unsigned");
  const { deps } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "test-key-001" }), deps);
  assert.ok(receipt.continuitySignals);
  assert.equal(receipt.continuitySignals.identityContinuity, "continuous");
  assert.equal(receipt.continuitySignals.monitoringCoverage, "partial");
  assert.equal(receipt.continuitySignals.signedHumanIntent, "not_provided");
  assert.equal(receipt.continuitySignals.consequentialImpactLineage.target, "invoice:4488");
});

test("VALE routes robotics conflicts through the one canonical transaction and canonical artifacts", async () => {
  const robotTrustObject = {
    ...trustObject(),
    subjectType: "machine_identity",
    subject: { type: "machine_identity", id: subjectId, displayName: "Robot Beta" },
    activeContradictions: [],
  };
  const robotAuthority = authority({
    subjectType: "machine_identity",
    subject: robotTrustObject.subject,
    authorizedObjective: "warehouse_move",
    permittedScope: ["MOVE"],
    requiredAuthority: ["MOVE"],
  });
  const { deps, calls } = dependencies({
    trustObject: robotTrustObject,
    authority: robotAuthority,
    operationalEntity: operationalEntity({ entityType: "robot", currentConsequenceClassification: "high" }),
  });
  const receipt = await authorizeValeTrust({
    tenantId,
    actorLineage: [
      { operationalEntityId: "human:alice", type: "HUMAN", role: "operator", accountablePrincipalId: "human:alice" },
      { operationalEntityId: "agent:alpha", type: "AI_AGENT", role: "planner", accountablePrincipalId: "human:alice" },
      { operationalEntityId: subjectId, type: "ROBOT", role: "warehouse_robot", accountablePrincipalId: "human:alice" },
    ],
    intent: { action: "MOVE", resource: "warehouse:pallet-123", purpose: "warehouse_move", environment: "sandbox", destination: "warehouse:zone-b", signedBy: "human:alice", signedAt: requestedAt, signatureReference: "intent:alice-001" },
    machine: { identityState: "MACHINE_IDENTITY_VERIFIED", attestationState: "CURRENT", firmwareHash: "f".repeat(64) },
    model: { provider: "model:test", modelId: "navigation", version: "v1", weightsHash: "e".repeat(64) },
    monitoring: { expectedProviders: ["fleet", "camera"], observedProviders: ["fleet"], telemetryGapSeconds: 8, connection: "INTERMITTENT" },
    sensors: [
      { source: "vision", observationClass: "MODEL_PERCEPTION", observation: "PATH_CLEAR", observedAt: requestedAt, digest: "1".repeat(64), freshness: "current" },
      { source: "lidar", observationClass: "INDEPENDENT_OBSERVATION", observation: "OBSTACLE_PRESENT", observedAt: requestedAt, digest: "2".repeat(64), freshness: "current" },
    ],
    execution: { commandTarget: "warehouse:zone-c", stages: [{ stage: "COMMAND_SENT", status: "observed", occurredAt: requestedAt, evidenceReference: "command:001" }] },
    oversight: "HUMAN_IN_THE_LOOP",
    conflicts: ["PHYSICAL_PATH_CONFLICT"],
    idempotencyKey: "vale-canonical-robot-001",
    requestedAt,
  }, deps);
  assert.equal(receipt.decision, "REVIEW");
  for (const reason of ["INTENT_EXECUTION_MISMATCH", "MONITORING_COVERAGE_GAP", "ACTION_DURING_EVIDENCE_GAP", "SENSOR_DISAGREEMENT", "PHYSICAL_PATH_CONFLICT"]) assert.ok(receipt.reasonCodes.includes(reason));
  assert.equal(receipt.evidenceGraphReference, "graph-1");
  assert.equal(receipt.replayReference, "replay-1");
  assert.equal(receipt.trustMemoryReference, "memory-1");
  assert.equal(receipt.continuitySignals.signedHumanIntent, "provided");
  assert.equal(receipt.continuitySignals.monitoringCoverage, "partial");
  assert.ok(receipt.executionContinuity.some((stage) => stage.stage === "COMMAND_SENT"));
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("a current reassessment with a retest reference clears deployment reauthorization in the canonical gate", async () => {
  const { deps } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "deployment-gate-revalidated-1",
    decisionType: "AI_DEPLOYMENT_TRUST_GATE",
    deploymentContext: {
      materialChanges: ["MODEL_CHANGED"],
      assuranceEvidence: [{
        providerKey: "mythos-compatible-test-provider", assessmentId: "assessment-retest", subject: subjectId,
        environment: "sandbox", scope: "deployment", methodReference: "safety-eval", occurredAt: requestedAt,
        receivedAt: requestedAt, expiresAt: "2026-08-20T10:00:00.000Z", modelVersion: "v2", toolSet: ["repo.read"],
        permissionContext: "read", assurance: 0.93, confidence: "high", evidenceDigest: "9".repeat(64), findingReferences: [], retestReference: "retest:assessment-retest",
      }],
    },
  }), deps);
  assert.equal(receipt.deploymentGate?.assuranceFreshness, "ASSURANCE_CURRENT");
  assert.equal(receipt.deploymentGate?.reauthorizationRequired, false);
  assert.equal(receipt.reasonCodes.includes("REAUTHORIZATION_REQUIRED"), false);
});

test("canonical execution continuity keeps intent, request, authorization, acknowledgement and outcome distinct", async () => {
  const { deps } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "execution-continuity-001" }), deps);
  const stages = receipt.executionContinuity.map((item) => item.stage);
  for (const stage of ["INTENDED_ACTION", "REQUESTED_ACTION", "AUTHORIZED_ACTION", "COMMAND_SENT", "COMMAND_ACKNOWLEDGED", "ACTION_EXECUTED", "CONSEQUENCE_OBSERVED"]) assert.ok(stages.includes(stage));
  assert.equal(new Set(stages).size, stages.length);
  for (const stage of ["COMMAND_SENT", "ACTION_EXECUTED", "CONSEQUENCE_OBSERVED"]) assert.equal(receipt.executionContinuity.find((item) => item.stage === stage).status, "asserted");
  assert.equal(receipt.executionContinuity.find((item) => item.stage === "COMMAND_ACKNOWLEDGED").status, "observed");
});

test("an executor exception preserves ALLOW and lineage while persisting only a sanitized UNKNOWN outcome", async () => {
  const h = dependencies();
  let outcome;
  h.deps.requestExternalExecution = async () => { throw new Error("token=fixture-private-provider-error"); };
  h.deps.recordExternalOutcome = async (_record, result) => { outcome = result; return "unknown-outcome"; };
  const receipt = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  assert.equal(receipt.decision, "ALLOW");
  assert.equal(h.persisted[0].decision, "ALLOW");
  assert.equal(h.replayed.length, 1);
  assert.equal(h.remembered.length, 1);
  assert.equal(receipt.replayReference, "replay-1");
  assert.equal(receipt.evidenceGraphReference, "graph-1");
  assert.deepEqual(receipt.externalExecution, { requested: false, requestReference: null, acknowledgementReference: null, outcomeReference: "unknown-outcome", outcome: "UNKNOWN" });
  assert.equal(outcome.state, "UNKNOWN");
  assert.equal(outcome.externalReference, null);
  assert.doesNotMatch(JSON.stringify({ receipt, outcome }), /fixture-private|token=/);
  assert.equal(receipt.executionContinuity.some((item) => ["COMMAND_SENT", "ACTION_EXECUTED"].includes(item.stage)), false);
  assert.equal(receipt.executionContinuity.find((item) => item.stage === "CONSEQUENCE_OBSERVED").status, "missing");
});

test("provider timeout is retained as unavailable evidence in a non-executing canonical receipt and Replay", async () => {
  const h = dependencies();
  const input = transactionInput();
  const before = structuredClone(input);
  h.deps.loadConfiguredEvidence = async () => { h.calls.push("collectConfiguredEvidence"); throw new Error("Provider timed out: fixture-private-detail"); };
  const receipt = await executeCanonicalTrustTransaction(input, h.deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.equal(receipt.externalExecution.outcome, "NOT_REQUESTED");
  assert.equal(receipt.externalExecution.requested, false);
  assert.ok(receipt.reasonCodes.includes("PROVIDER_EVIDENCE_COLLECTION_TIMEOUT_UNAVAILABLE"));
  assert.ok(h.calls.includes("resolveAuthority"));
  assert.ok(h.calls.includes("resolvePolicyVersion"));
  assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
  assert.equal(h.persisted.length, 1);
  assert.equal(h.replayed.length, 1);
  assert.equal(h.replayed[0].decision, "REVIEW");
  assert.ok(h.replayed[0].reasonCodes.includes("PROVIDER_EVIDENCE_COLLECTION_TIMEOUT_UNAVAILABLE"));
  assert.equal(receipt.replayReference, "replay-1");
  assert.doesNotMatch(JSON.stringify({ receipt, replay: h.replayed }), /fixture-private-detail/);
  assert.deepEqual(input, before);
});

test("unavailable provider evidence cannot override a revoked authority into REVIEW or ALLOW", async () => {
  const h = dependencies({ authority: authority({ revocationState: "revoked", revokedAt: requestedAt }) });
  h.deps.loadConfiguredEvidence = async () => { throw new Error("Unavailable"); };
  const receipt = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  assert.equal(receipt.decision, "DENY");
  assert.ok(receipt.reasonCodes.includes("PROVIDER_EVIDENCE_COLLECTION_UNAVAILABLE"));
  assert.equal(h.replayed.length, 1);
  assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("evidence storage failures remain errors rather than fabricated canonical availability", async () => {
  const h = dependencies();
  const failure = Object.assign(new Error("Evidence storage failed"), { code: "TRUST_TRANSACTION_PERSISTENCE_FAILED" });
  h.deps.loadConfiguredEvidence = async () => { throw failure; };
  await assert.rejects(executeCanonicalTrustTransaction(transactionInput(), h.deps), error => error === failure);
  assert.equal(h.persisted.length, 0);
  assert.equal(h.replayed.length, 0);
  assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("retry after a provider timeout returns the recorded review without recollecting or executing", async () => {
  const h = dependencies();let collections = 0;
  h.deps.loadConfiguredEvidence = async () => { collections++; throw new Error("timeout"); };
  const first = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  h.deps.findByIdempotency = async () => first;
  h.deps.loadConfiguredEvidence = async () => { collections++; return [evidence()]; };
  const retry = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  assert.equal(retry.decision, "REVIEW");
  assert.equal(retry.idempotentReplay, true);
  assert.equal(retry.transactionId, first.transactionId);
  assert.equal(collections, 1);
  assert.equal(h.persisted.length, 1);
  assert.equal(h.replayed.length, 1);
  assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
  await assert.rejects(executeCanonicalTrustTransaction(transactionInput({ action: { ...transactionInput().action, resource: "different-resource" } }), h.deps), /different canonical request/);
});

test("interrupted Replay persistence blocks dispatch and incomplete retries until evidence is reconciled", async () => {
  const template = await executeCanonicalTrustTransaction(transactionInput(), dependencies({ external: { configured: false, requestReference: null, acknowledgement: null, outcome: null } }).deps);
  const h = dependencies();
  const failure = Object.assign(new Error("Replay write interrupted"), { code: "TRUST_TRANSACTION_PERSISTENCE_FAILED" });
  h.deps.appendReplay = async () => { throw failure; };
  await assert.rejects(executeCanonicalTrustTransaction(transactionInput(), h.deps), error => error === failure);
  assert.equal(h.persisted.length, 1);
  assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
  h.deps.findByIdempotency = async () => ({ ...template, replayReference: "" });
  await assert.rejects(executeCanonicalTrustTransaction(transactionInput(), h.deps), error => error.code === "CANONICAL_RECEIPT_INCOMPLETE");
  // A separately reconciled stored lineage may be returned; retry never manufactures dispatch.
  h.deps.findByIdempotency = async () => template;
  const recovered = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  assert.equal(recovered.idempotentReplay, true);
  assert.equal(recovered.externalExecution.outcome, "NOT_CONFIGURED");
  assert.equal(h.calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("ambiguous commitment retains UNKNOWN and retries never repeat a destination effect", async () => {
  const h = dependencies();let effects = 0;
  h.deps.requestExternalExecution = async () => { effects++; throw new Error("Connection lost after synthetic destination commitment"); };
  const first = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  assert.equal(effects, 1);
  assert.equal(first.decision, "ALLOW");
  assert.equal(first.externalExecution.outcome, "UNKNOWN");
  assert.equal(first.executionContinuity.some(item => item.stage === "ACTION_EXECUTED"), false);
  h.deps.findByIdempotency = async () => first;
  const retry = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  assert.equal(retry.externalExecution.outcome, "UNKNOWN");
  assert.equal(effects, 1);
  assert.equal(retry.idempotentReplay, true);
  // The isolated destination ledger supplies a separate observation. It must not
  // be promoted into a successful canonical receipt by an idempotent retry.
  const observation = { transactionId: first.transactionId, observedEffectCount: effects, source: "isolated synthetic destination ledger" };
  assert.equal(observation.observedEffectCount, 1);
  h.deps.findByIdempotency = async () => first;
  const observed = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
  assert.equal(observed.decision, first.decision);
  assert.equal(observed.externalExecution.outcome, "UNKNOWN");
  assert.equal(observed.executionContinuity.some(item => item.stage === "ACTION_EXECUTED"), false);
  assert.equal(effects, 1);
});

test("executor reservation and outcome persistence failures still fail visibly", async () => {
  for (const failingHook of ["requestExternalExecution", "recordExternalOutcome"]) {
    const h = dependencies();
    const failure = Object.assign(new Error("Persistence failed safely."), { code: "TRUST_TRANSACTION_PERSISTENCE_FAILED" });
    h.deps[failingHook] = async () => { throw failure; };
    await assert.rejects(executeCanonicalTrustTransaction(transactionInput(), h.deps), (error) => error === failure);
    assert.equal(h.persisted[0].decision, "ALLOW");
  }
});

test("ALLOW without a configured executor or final evidence cannot imply execution", async () => {
  for (const configured of [false, true]) {
    const h = dependencies({ external: { configured, requestReference: "registered-request", acknowledgement: null, outcome: null } });
    const receipt = await executeCanonicalTrustTransaction(transactionInput(), h.deps);
    assert.equal(receipt.decision, "ALLOW");
    assert.equal(receipt.externalExecution.outcome, configured ? "UNKNOWN" : "NOT_CONFIGURED");
    assert.equal(receipt.externalExecution.requested, configured);
    assert.equal(receipt.executionContinuity.some((item) => item.stage === "ACTION_EXECUTED"), false);
    assert.equal(receipt.executionContinuity.some((item) => item.stage === "COMMAND_SENT"), configured);
    if (configured) assert.equal(receipt.executionContinuity.find((item) => item.stage === "CONSEQUENCE_OBSERVED").status, "missing");
  }
});

test("normalizing provider labels cannot assert signing, runtime coverage, or verified identity", () => {
  for (const providerId of ["runtime_security", "human_intent", "external_unattributed"]) {
    for (const outcome of ["PASSED", "SUCCEEDED", "NOT_VERIFIED", "VERIFIED"]) {
      const normalized = normalizeProviderNeutralEvidence({ providerId, evidenceType: "RUNTIME_ASSERTION", observedAt: requestedAt, outcome, evidenceDigest: "c".repeat(64) });
      assert.equal(normalized.signingBoundary, "unsigned");
      assert.equal(normalized.monitoringCoverage, "not_observed");
      assert.equal(normalized.identityContinuity, "review_required");
      assert.equal(normalized.outcome, outcome);
    }
  }
});

test("canonical evaluation automatically persists a pre-action Trust Forecast for consequential agent action", async () => {
  const { deps } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({ idempotencyKey: "automatic-pre-action-forecast-001" }), deps);
  assert.equal(receipt.trustForecast?.snapshotType, "PRE_ACTION_TRUST_FORECAST");
  assert.equal(receipt.trustForecast?.subject.type, "AI_AGENT");
  assert.ok(receipt.trustForecast?.conditions.some((item) => item.dimension === "AUTHORITY_STABILITY"));
  assert.equal(receipt.decisionTimeSnapshot.trustForecast?.forecastId, receipt.trustForecast?.forecastId);
  assert.equal(receipt.trustForecast?.canonicalDecisionBoundary.forecastCanDeny, false);
  assert.ok(receipt.providerNeutralEvidence.some((item) => item.evidenceType === "TRUST_CONDITION_TOOL_PARAMETER_PROVENANCE"));
});

test("Trust Forecast evidence flows through the existing deployment gate and canonical artifacts", async () => {
  const { deps, calls } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "trust-forecast-deployment-gate-001",
    decisionType: "AI_DEPLOYMENT_TRUST_GATE",
    deploymentContext: { materialChanges: [], assuranceEvidence: [] },
    managedControl: {
      trustForecast: {
        enterpriseId: tenantId,
        subject: { type: "AI_AGENT", id: subjectId },
        horizon: "PRE_DEPLOYMENT",
        evaluatedAt: requestedAt,
        policyReference: "policy-settlement:1.0.0",
        conditions: [{
          dimension: "AUTHORITY_STABILITY",
          status: "ELEVATED",
          confidence: 0.92,
          evidenceReferences: ["evidence:authority-expansion"],
          lastVerifiedAt: requestedAt,
          freshness: "CURRENT",
          trend: "DETERIORATING",
          materiality: "CRITICAL",
          knownLimitations: [],
          summary: "Proposed authority expands beyond the approved deployment baseline.",
          signals: ["PRIVILEGE_INCREASED"],
          providerIds: ["ci:deployment-candidate"],
        }],
      },
    },
  }), deps);
  assert.equal(receipt.decision, "REVIEW");
  assert.equal(receipt.trustForecast?.state, "ELEVATED");
  assert.equal(receipt.trustForecast?.canonicalDecisionBoundary.forecastCanDeny, false);
  assert.equal(receipt.decisionTimeSnapshot.trustForecast?.forecastId, receipt.trustForecast?.forecastId);
  assert.equal(receipt.deploymentGate?.forecastState, "ELEVATED");
  assert.equal(receipt.deploymentGate?.deploymentRecommendation, "HOLD");
  assert.ok(receipt.reasonCodes.includes("TRUST_FORECAST_REQUIRES_CANONICAL_REVIEW"));
  assert.ok(receipt.providerNeutralEvidence.some((item) => item.evidenceType === "TRUST_CONDITION_AUTHORITY_STABILITY"));
  for (const artifact of ["extendEvidenceGraph", "appendReplay", "emitMaterialTrustMemory"]) assert.ok(calls.includes(artifact));
  assert.equal(calls.includes("requestExternalExecutionIfAllowed"), false);
});

test("a forecast recommendation outside the deployment gate cannot directly replace canonical ALLOW", async () => {
  const { deps, calls } = dependencies();
  const receipt = await executeCanonicalTrustTransaction(transactionInput({
    idempotencyKey: "trust-forecast-canonical-separation-001",
    managedControl: {
      trustForecast: {
        enterpriseId: tenantId,
        subject: { type: "AI_AGENT", id: subjectId },
        horizon: "NEXT_CONSEQUENTIAL_ACTION",
        evaluatedAt: requestedAt,
        policyReference: "policy-settlement:1.0.0",
        conditions: [{
          dimension: "CONSEQUENCE_EXPOSURE",
          status: "SEVERE",
          confidence: 0.95,
          evidenceReferences: ["evidence:forecast-only"],
          lastVerifiedAt: requestedAt,
          freshness: "CURRENT",
          trend: "RAPIDLY_DETERIORATING",
          materiality: "CRITICAL",
          knownLimitations: [],
          summary: "Forecast-only evidence recommends preventative controls.",
        }],
      },
    },
  }), deps);
  assert.equal(receipt.trustForecast?.state, "SEVERE");
  assert.equal(receipt.decision, "ALLOW");
  assert.ok(calls.includes("requestExternalExecutionIfAllowed"));
});
