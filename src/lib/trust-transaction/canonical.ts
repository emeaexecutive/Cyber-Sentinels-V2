import { createDecisionEnvelope } from "../trust-fabric/control-plane.ts";
import { MODEL_APPROVAL_EVIDENCE, type TrustedModelState } from "../../../lib/trust-fabric/model-approval.ts";
import { evaluateTrustContract } from "../trust-fabric/contracts.ts";
import { deterministicUuid, hashCanonical } from "../trust-core/hash.ts";
import {
  classifyOperationalConsequence,
  createOperationalEntity,
  type OperationalConsequenceClassification,
  type OperationalEntity,
  type OperationalEntityResolutionInput,
} from "../../../lib/operational-entities/operational-entity.ts";
import {
  classifyEvidenceIndependence,
  createDecisionTimeSnapshot,
  type DecisionTimeSnapshot,
  type EnforcementChain,
  type ManagedControlEvidence,
  type ResponsibilityLineage,
} from "../../../lib/operational-entities/federated-evidence.ts";
import type {
  EnterpriseSubjectClass,
  EnterpriseTrustObject,
  FabricReference,
  TrustContract,
  TrustFabricDecisionEnvelope,
} from "../trust-fabric/types.ts";
import { evaluateExternalEffectBoundary, type ExternalEffectKind } from "../trust-fabric/external-effect-boundary.ts";
import { evaluatePurposeLineage, type PurposeLineageContext } from "../trust-fabric/purpose-lineage.ts";
import { deriveTrustConfidence, type TrustConclusionConfidence } from "../../../lib/trust-intelligence.ts";
import { normalizeProviderNeutralEvidence, type ProviderNeutralEvidence } from "../../../lib/providers/adapters.ts";
import {
  evaluateAuthorityIntegrity,
  type AuthorityIntegrityAssessment,
  type AuthorityIntegrityEvaluationInput,
} from "../../../lib/trust-fabric/authority-integrity.ts";
import {
  createPreActionTrustForecastInput,
  type TrustForecast,
  type TrustForecastEvaluationInput,
  type ForecastSubjectType,
} from "../../../lib/trust-fabric/trust-forecast.ts";
import { createTrustTwin, type TrustTwin } from "../../../lib/trust-fabric/trust-twin.ts";
import type { AdaptiveVerificationRequirement } from "../../../lib/trust-fabric/adaptive-verification.ts";
import { createSentinelTrustBrief, type SentinelTrustBrief } from "../../../lib/trust-fabric/sentinel-agents.ts";
import {
  evaluateModelStateIntegrity,
  type ApprovedModelStateSnapshot,
  type CurrentObservedModelState,
  type ModelStateChangeProvenance,
  type ModelStateIntegrityAssessment,
  type ModelStateRetrospectiveAdvisory,
} from "../../../lib/trust-fabric/model-state-integrity.ts";

export type CanonicalTransactionDecision = "ALLOW" | "REVIEW" | "DENY";
export type CanonicalOperationalState = "verified" | "degraded" | "suspended";
export type ExternalOutcomeState = "SUCCEEDED" | "FAILED" | "UNKNOWN";

export type DeploymentAssuranceEvidence = {
  providerKey: string;
  assessmentId: string;
  subject: string;
  environment: string;
  scope: string;
  methodReference: string;
  occurredAt: string;
  receivedAt: string;
  expiresAt: string;
  modelVersion: string | null;
  toolSet: string[];
  permissionContext: string | null;
  assurance: number | null;
  confidence: string;
  evidenceDigest: string;
  findingReferences: string[];
  retestReference: string | null;
};

export type DeploymentGateContext = {
  environment?: string;
  release?: string;
  materialChanges?: string[];
  assuranceEvidence?: DeploymentAssuranceEvidence[];
  environmentAttestation?: Record<string, unknown> | null;
  providerNeutralFindings?: Record<string, unknown>[] | null;
  approvedModelState?: ApprovedModelStateSnapshot | null;
  currentObservedModelState?: CurrentObservedModelState | null;
  modelStateChangeProvenance?: Partial<ModelStateChangeProvenance> | null;
  modelValidation?: { validationReference: string; validatedBaselineDigest: string; reassessmentReference?: string | null } | null;
  retrospectiveModelStateAdvisory?: ModelStateRetrospectiveAdvisory | null;
};

export type DeploymentGateSummary = {
  decisionType: string;
  materialChanges: string[];
  assuranceFreshness: "ASSURANCE_CURRENT" | "ASSURANCE_STALE" | "ASSURANCE_EXPIRED" | "ASSURANCE_INVALIDATED_BY_CHANGE" | "ASSURANCE_UNPROVEN";
  assuranceEvidenceCount: number;
  currentAssuranceCount: number;
  staleEvidenceCount: number;
  reauthorizationRequired: boolean;
  pendingRevalidation: string[];
  forecastReference: string | null;
  forecastState: TrustForecast["state"] | null;
  deploymentRecommendation: TrustForecast["deploymentRecommendation"] | null;
  requiredControls: TrustForecast["requiredControls"];
  evidenceGaps: string[];
  modelIntegrityState: ModelStateIntegrityAssessment["modelIntegrityState"] | null;
  validationState: ModelStateIntegrityAssessment["validationLineage"]["status"] | null;
};

export type CanonicalContextEvidence = {
  providerClass: string;
  providerKey: string;
  evidenceType: string;
  observedAt: string;
  outcome: string;
  evidenceDigest: string;
  metadata?: Record<string, unknown>;
};

export type ExternalEffectBoundaryContext = {
  target: string;
  externalEffect: ExternalEffectKind;
  credentialReference?: string | null;
  externalChannel?: string | null;
};

export type PurposeLineageBoundaryContext = PurposeLineageContext;

export type ExecutionContinuityStage =
  | "INTENDED_ACTION"
  | "REQUESTED_ACTION"
  | "AUTHORIZED_ACTION"
  | "COMMAND_SENT"
  | "COMMAND_ACKNOWLEDGED"
  | "ACTION_EXECUTED"
  | "WORLD_STATE_CHANGED"
  | "CONSEQUENCE_OBSERVED";

export type ExecutionContinuityRecord = {
  stage: ExecutionContinuityStage;
  status: "observed" | "asserted" | "missing" | "not_applicable";
  occurredAt: string | null;
  evidenceReference: string | null;
};

export type DecisionOutcomeReviewEvaluationStatus = "SUPPORTED" | "CONTRADICTED" | "HUMAN_OVERRIDDEN" | "PARTIALLY_SUPPORTED" | "UNRESOLVED";

export type HumanOverrideEvidence = {
  occurred: true;
  originalDecision: CanonicalTransactionDecision;
  resultingDecision: CanonicalTransactionDecision;
  actorReference: string | null;
  occurredAt: string | null;
  reason: string | null;
  evidenceReference: string | null;
};

export type DecisionOutcomeReview = {
  originalDecision: CanonicalTransactionDecision;
  decisionModelProvider: string | null;
  decisionModelName: string | null;
  decisionModelVersion: string | null;
  policyVersion: string;
  decisionReasonCodes: string[];
  humanOverride: HumanOverrideEvidence | null;
  providerOutcome: string | null;
  runtimeOutcome: string | null;
  destinationOutcome: string | null;
  adjudicatedOutcome: CanonicalTransactionDecision | null;
  evaluationStatus: DecisionOutcomeReviewEvaluationStatus;
};

export type DecisionOutcomeReviewInput = {
  originalDecision?: CanonicalTransactionDecision;
  decisionModelProvider?: string | null;
  decisionModelName?: string | null;
  decisionModelVersion?: string | null;
  policyVersion?: string;
  decisionReasonCodes?: string[];
  humanOverride?: {
    occurred?: boolean;
    originalDecision?: CanonicalTransactionDecision;
    resultingDecision: CanonicalTransactionDecision;
    actorReference?: string | null;
    occurredAt?: string | null;
    reason?: string | null;
    evidenceReference?: string | null;
  } | null;
  providerOutcome?: string | null;
  runtimeOutcome?: string | null;
  destinationOutcome?: string | null;
  adjudicatedOutcome?: CanonicalTransactionDecision | null;
  evaluationStatus: DecisionOutcomeReviewEvaluationStatus;
};

export type CanonicalTrustTransactionInput = {
  trustObject: { subjectType: EnterpriseSubjectClass; subjectId: string };
  action: {
    type: string;
    purpose: string;
    resource: string;
    environment: string;
    payloadDigest: string;
  };
  idempotencyKey: string;
  decisionType?: string | null;
  deploymentContext?: DeploymentGateContext | null;
  providerExecutionId?: string | null;
  previousTransactionId?: string | null;
  operationalEntityId?: string | null;
  requestedAt?: string;
  correlationId?: string;
  decisionContext?: {
    intentReference?: string | null;
    expectedAuthorityVersion?: string | null;
    expectedPolicyVersion?: string | null;
    currentEvidenceReferences?: string[];
    materialChangeReferences?: string[];
    clientAssertedMaterialChanges?: string[];
  } | null;
  decisionOutcomeReview?: DecisionOutcomeReviewInput | null;
  managedControl?: {
    responsibilityLineage?: Partial<ResponsibilityLineage>;
    providerHealth?: Record<string, string>;
    configurationRulesetDigest?: string;
    enforcementState?: Partial<EnforcementChain>;
    contradictions?: string[];
    reviewerState?: string;
    authorization?: { decision: CanonicalTransactionDecision; reasonCodes: string[] };
    humanIntent?: {
      signed?: boolean;
      status?: "provided" | "not_provided" | "pending";
      reference?: string | null;
      expiresAt?: string | null;
      sourceClassification?: ManagedControlEvidence["sourceClassification"];
    };
    monitoringCoverage?: "covered" | "partial" | "not_observed";
    oversightMode?: "HUMAN_IN_THE_LOOP" | "HUMAN_ON_THE_LOOP" | "HUMAN_OVER_THE_LOOP" | "AUTONOMOUS";
    executionStages?: ExecutionContinuityRecord[];
    contextEvidence?: CanonicalContextEvidence[];
    externalEffectBoundary?: ExternalEffectBoundaryContext;
    purposeLineage?: PurposeLineageBoundaryContext;
    authorityIntegrity?: AuthorityIntegrityEvaluationInput | null;
    trustForecast?: TrustForecastEvaluationInput | null;
  };
};

export type AuthenticatedTransactionActor = { id: string; type: "human" | "ai_agent"; authority: string };
export type SessionTenant = { id: string; name: string };
export type StoredProviderEvidence = {
  reference: string;
  type: string;
  providerId: string;
  providerEventId: string;
  providerSessionId: string;
  outcome: "PASSED" | "FAILED" | "INCONCLUSIVE" | "NOT_PERFORMED" | "UNKNOWN";
  observedAt: string;
  expiresAt: string | null;
  sourceDigest: string;
  assuranceLevel: number | null;
  correlationId: string;
  sourcePartyId?: string;
  sourceClassification?: ManagedControlEvidence["sourceClassification"];
  serverVerified?: boolean;
  normalizedEvidence?: Record<string, unknown>;
  schemaVersion?: string;
};
export type ResolvedPolicyVersion = {
  id: string;
  version: string;
  active: boolean;
  validFrom: string;
  validUntil: string | null;
  policyHash: string;
};
export type PreviousCanonicalTransaction = {
  transactionId: string;
  enterpriseId: string;
  trustState: CanonicalOperationalState;
  decision: CanonicalTransactionDecision;
  evidenceDigest: string;
  authorityReference: string;
  policyVersion: string;
  requestedAt?: string | null;
  authorityVersion?: string | null;
  consequence?: OperationalConsequenceClassification | null;
  reasonCodes?: string[];
  trustTwin?: TrustTwin | null;
};
export type CanonicalContinuitySignals = {
  identityContinuity: "continuous" | "review_required" | "interrupted";
  monitoringCoverage: "covered" | "partial" | "not_observed";
  signedHumanIntent: "provided" | "not_provided" | "pending";
  consequentialImpactLineage: {
    target: string;
    consequence: OperationalConsequenceClassification;
    evidenceProvider: string;
    humanReviewRequired: boolean;
  };
};

export type CanonicalDecisionRecord = {
  transactionId: string;
  enterpriseId: string;
  actorId: string;
  actorType: AuthenticatedTransactionActor["type"];
  operationalEntityId: string;
  accountableOwnerId: string;
  entityType: string;
  entityLifecycleState: string;
  trustObject: CanonicalTrustTransactionInput["trustObject"];
  workflowId: string;
  action: CanonicalTrustTransactionInput["action"];
  idempotencyKey: string;
  correlationId: string;
  requestedAt: string;
  decision: CanonicalTransactionDecision;
  trustState: CanonicalOperationalState;
  reasonCodes: string[];
  decisionEnvelope: TrustFabricDecisionEnvelope;
  decisionReference: string;
  authorityReference: string;
  authorityVersion: string | null;
  authorityEvidenceReferences: FabricReference[];
  policy: ResolvedPolicyVersion;
  evidence: StoredProviderEvidence[];
  evidenceDigest: string;
  evidenceComplete: boolean;
  evidenceFresh: boolean;
  evidenceReferences: FabricReference[];
  consequence: OperationalConsequenceClassification;
  confidenceInConclusion: TrustConclusionConfidence;
  timestamp: string;
  digest: string;
  previousTransactionId: string | null;
  changedConditions: string[];
  materialChange: boolean;
  responsibilityLineage: ResponsibilityLineage;
  evidenceIndependence: ReturnType<typeof classifyEvidenceIndependence>;
  decisionTimeSnapshot: DecisionTimeSnapshot;
  continuitySignals: CanonicalContinuitySignals;
  providerNeutralEvidence: ProviderNeutralEvidence[];
  deploymentGate: DeploymentGateSummary | null;
  executionContinuity: ExecutionContinuityRecord[];
  decisionOutcomeReview: DecisionOutcomeReview | null;
  authorityIntegrity: AuthorityIntegrityAssessment | null;
  authorityEvidenceSummary: AuthorityIntegrityAssessment["receiptSummary"] | null;
  trustForecast: TrustForecast | null;
  trustTwin: TrustTwin | null;
  adaptiveVerification: AdaptiveVerificationRequirement | null;
  sentinelTrustBrief: SentinelTrustBrief | null;
  modelStateIntegrity: ModelStateIntegrityAssessment | null;
};
export type PersistedCanonicalDecision = CanonicalDecisionRecord & {
  persistenceStatus: "CREATED" | "DUPLICATE";
};
export type ExternalExecutionResult = {
  // Null means the executor failed before it returned configuration/attempt evidence.
  configured: boolean | null;
  requestReference: string | null;
  acknowledgement?: { externalReference: string; acknowledgedAt: string } | null;
  outcome?: { state: ExternalOutcomeState; externalReference: string | null; occurredAt: string; reason: string } | null;
};
export type SafeCanonicalTransactionReceipt = {
  transactionId: string;
  correlationId: string;
  enterpriseId: string;
  operationalEntityId: string;
  accountableOwnerId: string;
  entityType: string;
  entityLifecycleState: string;
  actor: { id: string; type: string };
  trustObject: CanonicalTrustTransactionInput["trustObject"];
  action: Omit<CanonicalTrustTransactionInput["action"], "payloadDigest"> & { requestDigest: string };
  decision: CanonicalTransactionDecision;
  trustState: CanonicalOperationalState;
  reasonCodes: string[];
  evidence: Array<{ reference: string; type: string; providerId: string; providerEventId: string; sourceDigest: string; outcome: string; observedAt: string; expiresAt: string | null }>;
  evidenceComplete: boolean;
  evidenceFresh: boolean;
  evidenceReferences: FabricReference[];
  authorityReference: string;
  authorityVersion: string | null;
  authorityLineageReferences: FabricReference[];
  policy: { id: string; version: string; hash: string };
  decisionReference: string;
  evidenceGraphReference: string;
  replayReference: string;
  trustMemoryReference: string | null;
  materialChange: boolean;
  changedConditions: string[];
  responsibilityLineage: ResponsibilityLineage;
  evidenceIndependence: ReturnType<typeof classifyEvidenceIndependence>;
  decisionTimeSnapshot: DecisionTimeSnapshot;
  continuitySignals: CanonicalContinuitySignals;
  providerNeutralEvidence: ProviderNeutralEvidence[];
  deploymentGate: DeploymentGateSummary | null;
  executionContinuity: ExecutionContinuityRecord[];
  decisionOutcomeReview: DecisionOutcomeReview | null;
  authorityIntegrity: AuthorityIntegrityAssessment | null;
  authorityEvidenceSummary: AuthorityIntegrityAssessment["receiptSummary"] | null;
  trustForecast: TrustForecast | null;
  trustTwin: TrustTwin | null;
  adaptiveVerification: AdaptiveVerificationRequirement | null;
  sentinelTrustBrief: SentinelTrustBrief | null;
  modelStateIntegrity: ModelStateIntegrityAssessment | null;
  consequence: OperationalConsequenceClassification;
  confidenceInConclusion: TrustConclusionConfidence;
  timestamp: string;
  digest: string;
  externalExecution: {
    requested: boolean;
    requestReference: string | null;
    acknowledgementReference: string | null;
    outcomeReference: string | null;
    outcome: ExternalOutcomeState | "NOT_REQUESTED" | "NOT_CONFIGURED";
  };
  historyUrl: string;
  idempotentReplay: boolean;
};

export type CanonicalTrustTransactionDependencies = {
  loadTrustedModelState?(input: { enterpriseId: string; agentId: string; environment: string; evaluatedAt: string }): Promise<TrustedModelState>;
  authenticateActor(): Promise<AuthenticatedTransactionActor>;
  resolveTenantFromSession(actor: AuthenticatedTransactionActor): Promise<SessionTenant>;
  findByIdempotency(enterpriseId: string, idempotencyKey: string): Promise<SafeCanonicalTransactionReceipt | null>;
  loadTrustObject(enterpriseId: string, subjectType: EnterpriseSubjectClass, subjectId: string): Promise<EnterpriseTrustObject>;
  loadConfiguredEvidence(input: { enterpriseId: string; subjectId: string; actionEnvironment: string; operationalEntityId?: string | null; providerExecutionId?: string | null }): Promise<StoredProviderEvidence[]>;
  loadAuthority(enterpriseId: string, subjectType: EnterpriseSubjectClass, subjectId: string): Promise<TrustContract>;
  loadPolicy(enterpriseId: string, policyId: string, policyVersion: string): Promise<ResolvedPolicyVersion>;
  loadPreviousTransaction(enterpriseId: string, transactionId?: string | null): Promise<PreviousCanonicalTransaction | null>;
  resolveOperationalEntity?(tenantId: string, input: OperationalEntityResolutionInput): Promise<OperationalEntity>;
  persistDecision(record: CanonicalDecisionRecord): Promise<PersistedCanonicalDecision>;
  extendEvidenceGraph(record: PersistedCanonicalDecision): Promise<string>;
  appendReplay(record: PersistedCanonicalDecision): Promise<string>;
  emitTrustMemory(record: PersistedCanonicalDecision): Promise<string>;
  reserveExternalExecution?(record: PersistedCanonicalDecision): Promise<string>;
  requestExternalExecution(record: PersistedCanonicalDecision): Promise<ExternalExecutionResult>;
  recordExternalAcknowledgement(record: PersistedCanonicalDecision, result: NonNullable<ExternalExecutionResult["acknowledgement"]>): Promise<string>;
  recordExternalOutcome(record: PersistedCanonicalDecision, result: NonNullable<ExternalExecutionResult["outcome"]>): Promise<string>;
};

type TransactionContext = {
  input: CanonicalTrustTransactionInput;
  actor: AuthenticatedTransactionActor;
  tenant: SessionTenant;
  operationalEntity: OperationalEntity;
  trustObject: EnterpriseTrustObject;
  authority: TrustContract;
  policy: ResolvedPolicyVersion;
  evidence: StoredProviderEvidence[];
  evidenceFresh: boolean;
  authorityScopeValid: boolean;
  previous: PreviousCanonicalTransaction | null;
  record: CanonicalDecisionRecord;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digestPattern = /^[a-f0-9]{64}$/;
const referencePattern = /^[a-zA-Z0-9_.:/-]{1,180}$/;

const canonicalDecisionOutcomes = new Set<CanonicalTransactionDecision>(["ALLOW", "REVIEW", "DENY"]);
const allowedDecisionOutcomeReviewStatuses = new Set<DecisionOutcomeReviewEvaluationStatus>(["SUPPORTED", "CONTRADICTED", "HUMAN_OVERRIDDEN", "PARTIALLY_SUPPORTED", "UNRESOLVED"]);

function assertInput(input: CanonicalTrustTransactionInput) {
  if (!referencePattern.test(input.trustObject.subjectId) || !referencePattern.test(input.action.type) || !referencePattern.test(input.action.purpose)) throw new TypeError("Trust Object, action and purpose references are required.");
  if (!input.action.resource.trim() || input.action.resource.length > 300 || !referencePattern.test(input.action.environment)) throw new TypeError("A bounded action resource and environment are required.");
  if (!digestPattern.test(input.action.payloadDigest)) throw new TypeError("The action payload must be represented by a SHA-256 digest.");
  if (!/^[a-zA-Z0-9_.:-]{8,180}$/.test(input.idempotencyKey)) throw new TypeError("A valid idempotency key is required.");
  if (input.providerExecutionId && !uuidPattern.test(input.providerExecutionId)) throw new TypeError("Provider execution reference is invalid.");
  if (input.previousTransactionId && !uuidPattern.test(input.previousTransactionId)) throw new TypeError("Previous transaction reference is invalid.");
  if (input.correlationId && !uuidPattern.test(input.correlationId)) throw new TypeError("Correlation reference is invalid.");
  const decisionContext = input.decisionContext;
  if (decisionContext?.intentReference && !referencePattern.test(decisionContext.intentReference)) throw new TypeError("Intent reference is invalid.");
  for (const reference of [
    ...(decisionContext?.currentEvidenceReferences ?? []),
    ...(decisionContext?.materialChangeReferences ?? []),
  ]) {
    if (!referencePattern.test(reference)) throw new TypeError("Current-condition reference is invalid.");
  }
}

function optionalReviewText(value: unknown, field: string) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || !value.trim() || value.length > 500) throw new TypeError(`Decision-outcome review ${field} is invalid.`);
  return value.trim();
}

export function normalizeDecisionOutcomeReview(input: {
  review: DecisionOutcomeReviewInput | null | undefined;
  decision: CanonicalTransactionDecision;
  policyVersion: string;
  reasonCodes: string[];
}): DecisionOutcomeReview | null {
  const { review, decision, policyVersion, reasonCodes } = input;
  if (!review) return null;
  if (typeof review !== "object" || Array.isArray(review)) throw new TypeError("Decision-outcome review must be an object.");
  const evaluationStatus = review.evaluationStatus;
  if (!allowedDecisionOutcomeReviewStatuses.has(evaluationStatus)) {
    throw new TypeError("Unsupported decision-outcome review evaluation status.");
  }
  if (review.originalDecision && review.originalDecision !== decision) throw new TypeError("Decision-outcome review original decision does not match the immutable canonical decision.");
  if (review.policyVersion && review.policyVersion !== policyVersion) throw new TypeError("Decision-outcome review policy version does not match the immutable canonical decision.");
  if (review.decisionReasonCodes && (review.decisionReasonCodes.length !== reasonCodes.length || review.decisionReasonCodes.some((code, index) => code !== reasonCodes[index]))) {
    throw new TypeError("Decision-outcome review reason codes do not match the immutable canonical decision.");
  }
  if (review.adjudicatedOutcome !== null && review.adjudicatedOutcome !== undefined && !canonicalDecisionOutcomes.has(review.adjudicatedOutcome)) {
    throw new TypeError("Unsupported adjudicated decision outcome.");
  }
  const override = review.humanOverride;
  if (override && typeof override !== "object") throw new TypeError("Human override evidence must be an object.");
  if (override?.occurred === false) throw new TypeError("A false human override must be represented by null.");
  if (override?.originalDecision && override.originalDecision !== decision) throw new TypeError("Human override original decision does not match the immutable canonical decision.");
  if (override && !canonicalDecisionOutcomes.has(override.resultingDecision)) throw new TypeError("Human override resulting decision is invalid.");
  return {
    originalDecision: decision,
    decisionModelProvider: optionalReviewText(review.decisionModelProvider, "model provider"),
    decisionModelName: optionalReviewText(review.decisionModelName, "model name"),
    decisionModelVersion: optionalReviewText(review.decisionModelVersion, "model version"),
    policyVersion,
    decisionReasonCodes: [...reasonCodes],
    humanOverride: override ? {
      occurred: true,
      originalDecision: decision,
      resultingDecision: override.resultingDecision,
      actorReference: optionalReviewText(override.actorReference, "override actor reference"),
      occurredAt: optionalReviewText(override.occurredAt, "override timestamp"),
      reason: optionalReviewText(override.reason, "override reason"),
      evidenceReference: optionalReviewText(override.evidenceReference, "override evidence reference"),
    } : null,
    providerOutcome: optionalReviewText(review.providerOutcome, "provider outcome"),
    runtimeOutcome: optionalReviewText(review.runtimeOutcome, "runtime outcome"),
    destinationOutcome: optionalReviewText(review.destinationOutcome, "destination outcome"),
    adjudicatedOutcome: review.adjudicatedOutcome ?? null,
    evaluationStatus,
  };
}

function isSameIdempotentRequest(receipt: SafeCanonicalTransactionReceipt, input: CanonicalTrustTransactionInput, actor: AuthenticatedTransactionActor) {
  return receipt.actor.id === actor.id
    && receipt.trustObject.subjectType === input.trustObject.subjectType
    && receipt.trustObject.subjectId === input.trustObject.subjectId
    && receipt.action.type === input.action.type
    && receipt.action.purpose === input.action.purpose
    && receipt.action.resource === input.action.resource
    && receipt.action.environment === input.action.environment
    && receipt.action.requestDigest === input.action.payloadDigest;
}

export async function authenticateActor(dependencies: CanonicalTrustTransactionDependencies) {
  const actor = await dependencies.authenticateActor();
  if (!actor.id || !actor.authority) throw new Error("AUTHENTICATION_REQUIRED");
  return actor;
}

export async function resolveTenantFromSession(dependencies: CanonicalTrustTransactionDependencies, actor: AuthenticatedTransactionActor) {
  const tenant = await dependencies.resolveTenantFromSession(actor);
  if (!uuidPattern.test(tenant.id)) throw new Error("SESSION_TENANT_UNAVAILABLE");
  return tenant;
}

export async function resolveTrustObject(dependencies: CanonicalTrustTransactionDependencies, tenant: SessionTenant, input: CanonicalTrustTransactionInput) {
  const object = await dependencies.loadTrustObject(tenant.id, input.trustObject.subjectType, input.trustObject.subjectId);
  if (object.enterpriseId !== tenant.id || object.subjectId !== input.trustObject.subjectId || object.subjectType !== input.trustObject.subjectType) throw new Error("TRUST_OBJECT_TENANT_MISMATCH");
  return object;
}

export async function collectConfiguredEvidence(dependencies: CanonicalTrustTransactionDependencies, tenant: SessionTenant, trustObject: EnterpriseTrustObject, input: CanonicalTrustTransactionInput) {
  const evidence = await dependencies.loadConfiguredEvidence({ enterpriseId: tenant.id, subjectId: trustObject.subjectId, actionEnvironment: input.action.environment, operationalEntityId: input.operationalEntityId, providerExecutionId: input.providerExecutionId });
  return evidence.filter((item) => digestPattern.test(item.sourceDigest) && Boolean(item.providerEventId) && uuidPattern.test(item.correlationId));
}

export function validateEvidenceFreshness(evidence: StoredProviderEvidence[], maximumAgeSeconds: number, at: string) {
  const evaluatedAt = Date.parse(at);
  return evidence.length > 0 && evidence.every((item) => {
    const observedAt = Date.parse(item.observedAt);
    const expiresAt = item.expiresAt ? Date.parse(item.expiresAt) : Number.POSITIVE_INFINITY;
    return item.outcome === "PASSED" && Number.isFinite(observedAt) && evaluatedAt >= observedAt && evaluatedAt - observedAt <= maximumAgeSeconds * 1000 && expiresAt > evaluatedAt;
  });
}

export async function resolveAuthority(dependencies: CanonicalTrustTransactionDependencies, tenant: SessionTenant, trustObject: EnterpriseTrustObject) {
  const authority = await dependencies.loadAuthority(tenant.id, trustObject.subjectType, trustObject.subjectId);
  if (authority.enterpriseId !== tenant.id || authority.subjectId !== trustObject.subjectId || authority.subjectType !== trustObject.subjectType) throw new Error("AUTHORITY_TENANT_MISMATCH");
  return authority;
}

export function validateAuthorityScope(authority: TrustContract, input: CanonicalTrustTransactionInput, at: string) {
  const bounded = authority.authorityScope;
  return authority.revocationState === "active"
    && Date.parse(authority.issuedAt) <= Date.parse(at)
    && Date.parse(authority.expiresAt) > Date.parse(at)
    && authority.permittedScope.includes(input.action.type)
    && authority.authorizedObjective === input.action.purpose
    && (!bounded || bounded.permittedActions.includes(input.action.type))
    && (!bounded || bounded.permittedTargets.includes(input.action.resource))
    && (!bounded || bounded.environments.includes(input.action.environment));
}

function deriveDeploymentGate(input: {
  decisionType: string | null | undefined;
  deploymentContext: DeploymentGateContext | null | undefined;
  requestedAt: string;
  evidenceFresh: boolean;
  trustForecast: TrustForecast | null;
  modelStateIntegrity: ModelStateIntegrityAssessment | null;
}): DeploymentGateSummary | null {
  if (input.decisionType !== "AI_DEPLOYMENT_TRUST_GATE") return null;
  const materialChanges = Array.isArray(input.deploymentContext?.materialChanges)
    ? [...new Set(input.deploymentContext!.materialChanges.filter((value): value is string => typeof value === "string"))]
    : [];
  const assuranceEvidence = Array.isArray(input.deploymentContext?.assuranceEvidence)
    ? input.deploymentContext!.assuranceEvidence.filter((value): value is DeploymentAssuranceEvidence => Boolean(value))
    : [];
  const evaluatedAt = Date.parse(input.requestedAt);
  const activeEvidence = assuranceEvidence.filter((item) => {
    const expiresAt = Date.parse(item.expiresAt);
    return Number.isFinite(expiresAt) && expiresAt > evaluatedAt;
  });
  const staleEvidence = assuranceEvidence.filter((item) => {
    const expiresAt = Date.parse(item.expiresAt);
    return Number.isFinite(expiresAt) && expiresAt <= evaluatedAt;
  });
  let assuranceFreshness: DeploymentGateSummary["assuranceFreshness"] = "ASSURANCE_UNPROVEN";
  if (!assuranceEvidence.length) {
    assuranceFreshness = "ASSURANCE_UNPROVEN";
  } else if (staleEvidence.length) {
    assuranceFreshness = "ASSURANCE_EXPIRED";
  } else if (materialChanges.length > 0 && !activeEvidence.some((item) => Boolean(item.retestReference))) {
    assuranceFreshness = "ASSURANCE_INVALIDATED_BY_CHANGE";
  } else if (!input.evidenceFresh) {
    assuranceFreshness = "ASSURANCE_STALE";
  } else {
    assuranceFreshness = "ASSURANCE_CURRENT";
  }
  const forecastChanges = input.trustForecast?.materialChanges ?? [];
  const modelStateRequiresQualification = Boolean(input.modelStateIntegrity && !["EXACT_MATCH", "SUPPORTED_MATCH"].includes(input.modelStateIntegrity.modelIntegrityState));
  if (modelStateRequiresQualification) assuranceFreshness = "ASSURANCE_INVALIDATED_BY_CHANGE";
  const reauthorizationRequired = (materialChanges.length > 0 && assuranceFreshness !== "ASSURANCE_CURRENT")
    || modelStateRequiresQualification
    || input.trustForecast?.reauthorizationRequired === true;
  return {
    decisionType: "AI_DEPLOYMENT_TRUST_GATE",
    materialChanges,
    assuranceFreshness,
    assuranceEvidenceCount: assuranceEvidence.length,
    currentAssuranceCount: activeEvidence.length,
    staleEvidenceCount: staleEvidence.length,
    reauthorizationRequired,
    pendingRevalidation: reauthorizationRequired ? [...new Set([...materialChanges, ...forecastChanges, ...(input.modelStateIntegrity?.validationLineage.findings ?? []), ...(materialChanges.length || forecastChanges.length || modelStateRequiresQualification ? [] : ["assurance-evidence"])])] : [],
    forecastReference: input.trustForecast?.forecastId ?? null,
    forecastState: input.trustForecast?.state ?? null,
    deploymentRecommendation: input.trustForecast?.deploymentRecommendation ?? null,
    requiredControls: input.trustForecast?.requiredControls ?? [],
    evidenceGaps: input.trustForecast?.evidenceGaps ?? [],
    modelIntegrityState: input.modelStateIntegrity?.modelIntegrityState ?? null,
    validationState: input.modelStateIntegrity?.validationLineage.status ?? null,
  };
}

export async function resolvePolicyVersion(dependencies: CanonicalTrustTransactionDependencies, tenant: SessionTenant, authority: TrustContract, at: string) {
  const policy = await dependencies.loadPolicy(tenant.id, authority.policyId, authority.policyVersion);
  const time = Date.parse(at);
  // Bound sub-second storage/client clock skew without allowing a future policy
  // version to become materially active before its declared start.
  if (!policy.active || Date.parse(policy.validFrom) > time + 1_000 || (policy.validUntil && Date.parse(policy.validUntil) <= time)) throw new Error("POLICY_VERSION_INACTIVE");
  return policy;
}

function conditionChanges(previous: PreviousCanonicalTransaction | null, evidenceDigest: string, authorityReference: string, authorityVersion: string | null, policyVersion: string) {
  if (!previous) return ["INITIAL_TRUST_DECISION"];
  return [
    previous.evidenceDigest !== evidenceDigest ? "EVIDENCE_CHANGED" : null,
    previous.authorityReference !== authorityReference ? "AUTHORITY_CHANGED" : null,
    previous.authorityVersion !== undefined && previous.authorityVersion !== authorityVersion ? "AUTHORITY_VERSION_CHANGED" : null,
    previous.policyVersion !== policyVersion ? "POLICY_CHANGED" : null,
  ].filter((value): value is string => Boolean(value));
}

function deriveContinuitySignals(input: {
  decision: CanonicalTransactionDecision;
  consequence: OperationalConsequenceClassification;
  authority: TrustContract;
  evidenceFresh: boolean;
  trustObject: EnterpriseTrustObject;
  responsibilityLineage: ResponsibilityLineage;
  transactionInput: CanonicalTrustTransactionInput;
  providerNeutralEvidence: ProviderNeutralEvidence[];
}): CanonicalContinuitySignals {
  const providerNeutralEvidence = input.providerNeutralEvidence;
  const observedProviderEvidence = providerNeutralEvidence.filter((item) => !item.evidenceType.startsWith("TRUST_CONDITION_"));
  const monitoringCoverage = input.transactionInput.managedControl?.monitoringCoverage
    ?? (observedProviderEvidence.some((item) => item.monitoringCoverage === "covered")
      ? "covered"
      : observedProviderEvidence.length > 0
        ? "partial"
        : "not_observed");
  const reviewRequired = input.decision === "REVIEW" || input.transactionInput.managedControl?.humanIntent?.status === "pending";
  const identityContinuity = reviewRequired
    ? "review_required"
    : input.evidenceFresh && input.trustObject.activeContradictions.length === 0
      ? "continuous"
      : input.evidenceFresh
        ? "review_required"
        : "interrupted";
  const signedHumanIntent = input.transactionInput.managedControl?.humanIntent?.status ?? (input.transactionInput.managedControl?.humanIntent?.signed ? "provided" : "not_provided");
  return {
    identityContinuity,
    monitoringCoverage,
    signedHumanIntent,
    consequentialImpactLineage: {
      target: input.transactionInput.action.resource,
      consequence: input.consequence,
      evidenceProvider: input.responsibilityLineage.evidenceProvider,
      humanReviewRequired: input.decision === "REVIEW",
    },
  };
}

export function evaluateCanonicalTrustDecision(input: {
  trustedModelState?: TrustedModelState;
  tenant: SessionTenant;
  actor: AuthenticatedTransactionActor;
  operationalEntity: OperationalEntity;
  trustObject: EnterpriseTrustObject;
  authority: TrustContract;
  policy: ResolvedPolicyVersion;
  evidence: StoredProviderEvidence[];
  evidenceFresh: boolean;
  authorityScopeValid: boolean;
  previous: PreviousCanonicalTransaction | null;
  transactionInput: CanonicalTrustTransactionInput;
  requestedAt: string;
  correlationId: string;
}): CanonicalDecisionRecord {
  const evidenceReferences = input.evidence.map((item) => ({ type: "normalized_provider_evidence", id: item.reference }));
  const decisionEligibleEvidence = input.evidence.filter((item) => !["agent_asserted", "unconfirmed"].includes(item.sourceClassification ?? "provider_asserted"));
  const evidenceTypes = new Set(decisionEligibleEvidence.map((item) => item.type));
  const evidenceComplete = input.authority.requiredEvidenceTypes.every((type) => evidenceTypes.has(type));
  // Native identity proof and runtime assurance are separate requirements.
  // A failed runtime observation must deny execution without rewriting a valid
  // cryptographic identity proof as an identity failure in Receipt or Replay.
  const identityEvidenceFresh = input.authority.requiredEvidenceTypes.includes("NATIVE_ENTITY_IDENTITY_PROOF")
    ? validateEvidenceFreshness(decisionEligibleEvidence.filter((item) => item.type === "NATIVE_ENTITY_IDENTITY_PROOF"), input.authority.maximumEvidenceAgeSeconds, input.requestedAt)
    : input.evidenceFresh;
  const evidenceComponents = input.evidence.map((item) => ({ reference: item.reference, event: item.providerEventId, digest: item.sourceDigest, outcome: item.outcome, observedAt: item.observedAt, expiresAt: item.expiresAt }));
  const evidenceDigest = hashCanonical(input.trustedModelState?.approval.evidenceReference
    ? { evidence: evidenceComponents, modelApproval: input.trustedModelState.approval, modelIntegrityDigest: input.trustedModelState.integrity?.assessmentDigest ?? null }
    : evidenceComponents);
  const authorityEvidenceReferences = input.authority.evidenceReferences;
  const evaluation = evaluateTrustContract({
    contract: input.authority,
    evaluatedAt: input.requestedAt,
    identityState: identityEvidenceFresh ? "verified" : "degraded",
    authorityState: input.authorityScopeValid ? "verified" : "suspended",
    effectiveAuthority: input.authorityScopeValid ? input.authority.requiredAuthority : [],
    environmentState: input.trustObject.environmentState,
    scopeState: input.authorityScopeValid ? "verified" : "suspended",
    requestedScope: [input.transactionInput.action.type],
    activeProviders: decisionEligibleEvidence.map((item) => item.providerId),
    evidence: decisionEligibleEvidence.map((item) => ({ type: item.type, observedAt: item.observedAt, reference: { type: "normalized_provider_evidence", id: item.reference } })),
    monitoring: input.authority.monitoringRequirements,
    contradictions: input.trustObject.activeContradictions.map((item) => item.id),
    highestIncidentSeverity: input.trustObject.activeIncidents.length ? "material" : "none",
    humanReviewRequired: input.trustObject.activeReviews.some((item) => item.reviewRequired),
    correlationId: input.correlationId,
  });
  const missingAccountability = !input.operationalEntity.accountableOwnerId || input.operationalEntity.accountableOwnerId === "legacy_unresolved";
  const entityStateReason = input.operationalEntity.lifecycleState === "active"
    ? []
    : input.operationalEntity.lifecycleState === "revoked"
      ? ["ENTITY_REVOKED"]
      : input.operationalEntity.lifecycleState === "suspended"
      ? ["ENTITY_SUSPENDED"]
        : ["ENTITY_NOT_ENROLLED"];
  const technologyProvider = input.evidence[0]?.providerId ?? "not_configured";
  const responsibilityLineage: ResponsibilityLineage = {
    businessOwner: input.operationalEntity.accountableOwnerId,
    controlOwner: input.transactionInput.managedControl?.responsibilityLineage?.controlOwner ?? input.operationalEntity.accountableOwnerId,
    policyApprover: input.transactionInput.managedControl?.responsibilityLineage?.policyApprover ?? input.authority.approver,
    controlOperator: input.transactionInput.managedControl?.responsibilityLineage?.controlOperator ?? "customer:unassigned",
    technologyProvider: input.transactionInput.managedControl?.responsibilityLineage?.technologyProvider ?? technologyProvider,
    identityAuthorizationProvider: input.transactionInput.managedControl?.responsibilityLineage?.identityAuthorizationProvider ?? technologyProvider,
    operationalEntity: input.operationalEntity.entityId,
    runtimeProvider: input.transactionInput.managedControl?.responsibilityLineage?.runtimeProvider ?? "runtime:not_observed",
    destinationSystem: input.transactionInput.managedControl?.responsibilityLineage?.destinationSystem ?? input.transactionInput.action.resource,
    evidenceProvider: input.transactionInput.managedControl?.responsibilityLineage?.evidenceProvider ?? technologyProvider,
    independentConfirmationSource: input.transactionInput.managedControl?.responsibilityLineage?.independentConfirmationSource ?? null,
    reviewer: input.transactionInput.managedControl?.responsibilityLineage?.reviewer ?? null,
  };
  const managedEvidence: ManagedControlEvidence[] = input.evidence.map((item) => ({
    evidenceId: item.reference,
    providerId: item.providerId,
    sourcePartyId: item.sourcePartyId ?? item.providerId,
    sourceClassification: item.sourceClassification ?? "provider_asserted",
    claim: item.outcome === "PASSED" ? "success" : item.outcome === "FAILED" ? "failure" : "unknown",
    providerNativeEventId: item.providerEventId,
    normalizedEvidence: { ...item.normalizedEvidence, type: item.type, outcome: item.outcome, assuranceLevel: item.assuranceLevel },
    evidenceDigest: item.sourceDigest,
    schemaVersion: item.schemaVersion ?? "1.0",
    observedAt: item.observedAt,
    supersedesEvidenceId: null,
    correctionOfEvidenceId: null,
  }));
  const evidenceIndependence = classifyEvidenceIndependence({
    evidence: managedEvidence,
    controlOperator: responsibilityLineage.controlOperator,
    technologyProvider: responsibilityLineage.technologyProvider,
  });
  const consequenceEvaluation = classifyOperationalConsequence({
    entity: input.operationalEntity,
    requestedAction: input.transactionInput.action.type,
    target: input.transactionInput.action.resource,
    tool: input.transactionInput.action.type,
    resource: input.transactionInput.action.resource,
    environment: input.transactionInput.action.environment,
    dataBoundary: /restricted|payment|financial|health|personal|credential|secret/i.test(`${input.transactionInput.action.resource} ${input.transactionInput.action.purpose}`) ? "restricted" : "standard",
    authority: { scope: input.authority.permittedScope },
    policy: { requiresHumanApproval: input.authority.humanReviewThresholds.length > 0 },
    businessContext: input.transactionInput.action.purpose,
    incidentContext: input.trustObject.activeIncidents[0]?.id ?? null,
  });
  const consequence = ["low", "moderate", "high", "critical"].includes(input.operationalEntity.currentConsequenceClassification)
    ? input.operationalEntity.currentConsequenceClassification
    : consequenceEvaluation.classification;
  const negativeEvidence = input.evidence.some((item) => item.outcome === "FAILED");
  const authorityIntegrityInput = input.transactionInput.managedControl?.authorityIntegrity;
  const resolvedPersistedEvidence = input.evidence.map((item) => {
    const normalized = item.normalizedEvidence ?? {};
    const observation = normalized.authorityObservation ?? normalized.authority_observation ?? normalized.observation;
    return {
      reference: item.reference,
      subjectReference: typeof normalized.subjectReference === "string" ? normalized.subjectReference : input.operationalEntity.entityId,
      sourceClassification: item.sourceClassification ?? "unconfirmed",
      serverVerified: item.serverVerified === true,
      observation: ["old_authority_accepted", "old_authority_rejected"].includes(String(observation))
        ? String(observation) as "old_authority_accepted" | "old_authority_rejected"
        : "not_observed" as const,
      observedAt: item.observedAt,
    };
  });
  const authorityIntegrity = authorityIntegrityInput
    ? evaluateAuthorityIntegrity({ ...authorityIntegrityInput, resolvedPersistedEvidence })
    : null;
  if (authorityIntegrity && authorityIntegrity.actionTimeEvidence.enterpriseId !== input.tenant.id) throw new Error("AUTHORITY_INTEGRITY_TENANT_SCOPE_MISMATCH");
  const approvedModelState = input.transactionInput.deploymentContext?.approvedModelState ?? null;
  const currentObservedModelState = input.transactionInput.deploymentContext?.currentObservedModelState ?? null;
  const incompleteModelStateEvidence = Boolean(approvedModelState) !== Boolean(currentObservedModelState);
  const modelStateIntegrity = input.trustedModelState ? input.trustedModelState.integrity : approvedModelState && currentObservedModelState
    ? evaluateModelStateIntegrity({
        enterpriseId: input.tenant.id,
        approved: approvedModelState,
        observed: currentObservedModelState,
        evaluatedAt: input.requestedAt,
        provenance: input.transactionInput.deploymentContext?.modelStateChangeProvenance,
        validation: input.transactionInput.deploymentContext?.modelValidation,
        retrospectiveAdvisory: input.transactionInput.deploymentContext?.retrospectiveModelStateAdvisory,
        previousAssessment: input.previous?.trustTwin?.modelStateIntegrity ?? null,
        actionReference: `${input.transactionInput.action.type}:${input.transactionInput.action.resource}`,
        destinationReference: input.transactionInput.action.resource,
      })
    : null;
  const suppliedForecastInput = input.transactionInput.managedControl?.trustForecast;
  const subjectTypeMap: Record<string, ForecastSubjectType> = {
    human: "HUMAN",
    ai_agent: "AI_AGENT",
    software_agent: "SOFTWARE_AGENT",
    workload: "WORKLOAD",
    machine: "MACHINE",
    robot: "ROBOT",
  };
  const authorityIntegrityFindings = authorityIntegrity?.findings.map((item) => item.code) ?? [];
  const modelStateFindings = modelStateIntegrity?.findings.map((item) => item.code) ?? (incompleteModelStateEvidence ? ["MODEL_STATE_EVIDENCE_INCOMPLETE"] : []);
  const contextualForecastFindings = (input.transactionInput.managedControl?.contextEvidence ?? [])
    .flatMap((item) => [item.evidenceType, item.outcome])
    .filter((finding) => ["MODEL_CONTROLLED_SECURITY_BOUNDARY", "MONITORING_COVERAGE_GAP", "IDENTITY_DISCONTINUITY", "STALE_AUTHORITY_STILL_ACTIVE"].includes(finding));
  const derivedForecastInput = createPreActionTrustForecastInput({
    enterpriseId: input.tenant.id,
    subject: { type: subjectTypeMap[input.operationalEntity.entityType] ?? subjectTypeMap[input.transactionInput.trustObject.subjectType] ?? "WORKLOAD", id: input.operationalEntity.entityId },
    evaluatedAt: input.requestedAt,
    policyReference: `${input.policy.id}:${input.policy.version}`,
    actorReference: `actor:${input.actor.id}`,
    authorityReference: input.authority.contractId,
    authorityScopeValid: input.authorityScopeValid,
    actionReference: `${input.transactionInput.action.type}:${input.transactionInput.action.resource}`,
    toolReference: input.transactionInput.action.type,
    parameterProvenanceReference: input.transactionInput.action.payloadDigest ? `digest:${input.transactionInput.action.payloadDigest}` : null,
    runtimeReference: `${input.operationalEntity.entityType}:${input.operationalEntity.lifecycleState}`,
    monitoringCoverage: input.transactionInput.managedControl?.monitoringCoverage ?? "unknown",
    destinationReference: input.transactionInput.action.resource,
    humanApproval: input.transactionInput.managedControl?.humanIntent?.signed || input.transactionInput.managedControl?.humanIntent?.status === "provided"
      ? "provided"
      : input.authority.humanReviewThresholds.length
        ? input.transactionInput.managedControl?.humanIntent?.status ?? "not_provided"
        : "not_required",
    consequence,
    evidenceReferences: input.evidence.map((item) => item.reference),
    evidenceFresh: input.evidenceFresh,
    evidenceComplete,
    recentChanges: input.transactionInput.deploymentContext?.materialChanges ?? [],
    authorityIntegrityFindings: [...new Set([...authorityIntegrityFindings, ...contextualForecastFindings, ...modelStateFindings])],
    canonicalTransactionReference: input.correlationId,
  });
  const forecastInput = suppliedForecastInput ?? derivedForecastInput;
  const trustTwin = createTrustTwin({
    enterpriseId: input.tenant.id,
    entity: { id: input.operationalEntity.entityId, type: forecastInput.subject.type },
    owner: input.operationalEntity.accountableOwnerId,
    purpose: input.transactionInput.action.purpose,
    evaluatedAt: input.requestedAt,
    actionContext: { type: input.transactionInput.action.type, purpose: input.transactionInput.action.purpose, environment: input.transactionInput.action.environment },
    authorityContext: { reference: input.authority.contractId, scopeValid: input.authorityScopeValid },
    forecastInput: {
      ...forecastInput,
      authorityIntegrityFindings: [...new Set([...(forecastInput.authorityIntegrityFindings ?? []), ...authorityIntegrityFindings, ...modelStateFindings])],
    },
    consequenceReach: {
      systems: [...new Set([...input.operationalEntity.environmentReferences, ...input.operationalEntity.workflowReferences, input.transactionInput.action.resource])],
      credentials: [input.authority.contractId],
      tools: [input.transactionInput.action.type],
      dataClasses: [consequence, /restricted|payment|financial|health|personal|credential|secret/i.test(`${input.transactionInput.action.resource} ${input.transactionInput.action.purpose}`) ? "restricted" : "standard"],
      destinations: [input.transactionInput.action.resource],
      downstreamAgents: [],
      productionResources: /prod/i.test(input.transactionInput.action.environment) ? [input.transactionInput.action.resource] : [],
      financialExposure: /payment|financial|transfer|currency|eur|usd|gbp/i.test(`${input.transactionInput.action.type} ${input.transactionInput.action.purpose} ${input.transactionInput.action.resource}`) ? [input.transactionInput.action.resource] : [],
      humanImpactingSystems: input.operationalEntity.entityType === "robot" ? [input.transactionInput.action.resource] : [],
    },
    budgetContext: {
      consequenceSeverity: consequence.toUpperCase(),
      dataSensitivity: /restricted|payment|financial|health|personal|credential|secret/i.test(`${input.transactionInput.action.resource} ${input.transactionInput.action.purpose}`) ? "RESTRICTED" : "STANDARD",
      privilegeLevel: input.authorityScopeValid ? "WITHIN_CURRENT_SCOPE" : "OUTSIDE_CURRENT_SCOPE",
      financialExposure: /payment|financial|transfer|currency|eur|usd|gbp/i.test(`${input.transactionInput.action.type} ${input.transactionInput.action.purpose} ${input.transactionInput.action.resource}`) ? "MATERIAL" : "NONE_OBSERVED",
      reversibility: /read|inspect|list|query/i.test(input.transactionInput.action.type) ? "HIGH" : "UNKNOWN",
      humanSafetyImpact: input.operationalEntity.entityType === "robot" ? "POTENTIAL" : "NONE_OBSERVED",
      regulatorySensitivity: /payment|financial|health|personal/i.test(`${input.transactionInput.action.resource} ${input.transactionInput.action.purpose}`) ? "SENSITIVE" : "STANDARD",
      authorityScope: input.authorityScopeValid ? "WITHIN_CURRENT_SCOPE" : "OUTSIDE_CURRENT_SCOPE",
      policyTolerance: ["high", "critical"].includes(consequence) ? "STRICT" : "STANDARD",
      monitoringConfidence: input.transactionInput.managedControl?.monitoringCoverage === "covered" ? 1 : input.transactionInput.managedControl?.monitoringCoverage === "partial" ? 0.5 : 0,
    },
    verificationPolicy: { policyReference: `${input.policy.id}:${input.policy.version}`, policyVersion: input.policy.version },
    verificationEvidence: [
      ...input.evidence.map((item) => ({ evidenceType: item.type, providerClass: /identity|mfa|session/i.test(item.type) ? "IDENTITY_PROVIDER" : /runtime|attestation|monitor/i.test(item.type) ? "RUNTIME_SECURITY_PROVIDER" : "APPLICATION_SIGNAL", providerKey: item.providerId, observedAt: item.observedAt, expiresAt: item.expiresAt, outcome: item.outcome, evidenceReferences: [item.reference], assurance: item.assuranceLevel, retestReference: null })),
      ...(input.transactionInput.managedControl?.contextEvidence ?? []).map((item) => ({ evidenceType: item.evidenceType, providerClass: item.providerClass, providerKey: item.providerKey, observedAt: item.observedAt, expiresAt: null, outcome: item.outcome, evidenceReferences: [`digest:${item.evidenceDigest}`], assurance: null, retestReference: typeof item.metadata?.retestReference === "string" ? item.metadata.retestReference : null })),
      ...(input.transactionInput.deploymentContext?.assuranceEvidence ?? []).map((item) => ({ evidenceType: `${item.methodReference} runtime attestation model tool configuration`, providerClass: "AI_ASSURANCE_PROVIDER", providerKey: item.providerKey, observedAt: item.occurredAt, expiresAt: item.expiresAt, outcome: item.confidence, evidenceReferences: [`digest:${item.evidenceDigest}`], assurance: item.assurance, retestReference: item.retestReference })),
      ...(input.transactionInput.managedControl?.humanIntent?.reference ? [{ evidenceType: "SIGNED_HUMAN_INTENT", providerClass: "APPLICATION_SIGNAL", providerKey: "human_intent", observedAt: input.requestedAt, expiresAt: null, outcome: input.transactionInput.managedControl.humanIntent.status ?? "provided", evidenceReferences: [input.transactionInput.managedControl.humanIntent.reference], assurance: 1, retestReference: null }] : []),
    ],
    proposedChanges: [...new Set([...(input.transactionInput.deploymentContext?.materialChanges ?? []), ...authorityIntegrityFindings, ...contextualForecastFindings, ...modelStateFindings])],
    previousTwin: input.previous?.trustTwin ?? null,
    modelStateIntegrity,
    authorityIntegrity,
  });
  const trustForecast = trustTwin.trustForecast;
  const sentinelTrustBrief = createSentinelTrustBrief({
    enterpriseId: input.tenant.id,
    currentTwin: trustTwin,
    evaluatedAt: input.requestedAt,
  });
  if (trustTwin.enterpriseId !== input.tenant.id) throw new Error("TRUST_TWIN_TENANT_SCOPE_MISMATCH");
  if (trustForecast && trustForecast.enterpriseId !== input.tenant.id) throw new Error("TRUST_FORECAST_TENANT_SCOPE_MISMATCH");
  const currentAuthorityVersion = input.authority.authorityVersion ?? null;
  const expectedAuthorityVersionChanged = Boolean(
    input.transactionInput.decisionContext?.expectedAuthorityVersion
    && input.transactionInput.decisionContext.expectedAuthorityVersion !== currentAuthorityVersion,
  );
  const expectedPolicyVersionChanged = Boolean(
    input.transactionInput.decisionContext?.expectedPolicyVersion
    && input.transactionInput.decisionContext.expectedPolicyVersion !== input.policy.version,
  );
  const clientAssertedMaterialChanges = input.transactionInput.decisionContext?.clientAssertedMaterialChanges ?? [];
  const requestedCurrentEvidenceReferences = input.transactionInput.decisionContext?.currentEvidenceReferences ?? [];
  const currentEvidenceReferenceSet = new Set(input.evidence.map((item) => item.reference));
  const unresolvedCurrentEvidenceReferences = requestedCurrentEvidenceReferences.filter((reference) => !currentEvidenceReferenceSet.has(reference));
  const materialChangeReferences = input.transactionInput.decisionContext?.materialChangeReferences ?? [];
  const humanIntent = input.transactionInput.managedControl?.humanIntent;
  const humanApprovalRequired = input.authority.humanReviewThresholds.length > 0;
  const humanApprovalAuthoritative = Boolean(
    humanIntent?.signed
    && humanIntent.reference
    && humanIntent.status === "provided"
    && !["agent_asserted", "unconfirmed"].includes(humanIntent.sourceClassification ?? "human_reviewed"),
  );
  const humanApprovalStale = Boolean(
    humanApprovalAuthoritative
    && humanIntent?.expiresAt
    && Date.parse(humanIntent.expiresAt) <= Date.parse(input.requestedAt),
  );
  const humanApprovalState = !humanApprovalRequired
    ? "NOT_REQUIRED" as const
    : humanApprovalStale
      ? "STALE" as const
      : humanApprovalAuthoritative
        ? "CURRENT" as const
        : humanIntent?.reference
          ? "AGENT_ASSERTED" as const
          : "MISSING" as const;
  const runtimeAuthority = authorityIntegrity?.runtimeAuthority ?? null;
  const runtimeProvesActionIneffective = Boolean(
    runtimeAuthority
    && runtimeAuthority.runtimeState !== "INSUFFICIENT_EVIDENCE"
    && !runtimeAuthority.runtimeEffectiveAuthority.includes(input.transactionInput.action.type),
  );
  const destinationProvesActionIneffective = Boolean(
    runtimeAuthority?.destinationEffectiveAuthority
    && runtimeAuthority.destinationState !== "INSUFFICIENT_EVIDENCE"
    && !runtimeAuthority.destinationEffectiveAuthority.includes(input.transactionInput.action.type),
  );
  const contextEvidenceTypes = new Set((input.transactionInput.managedControl?.contextEvidence ?? []).map((item) => item.evidenceType));
  const contextContradictions = [
    ...(input.transactionInput.managedControl?.contradictions ?? []),
    ...(authorityIntegrity?.findings.map((item) => item.code) ?? []),
    ...(authorityIntegrity?.requiredActions.filter((item) => item !== "NO_ACTION_REQUIRED") ?? []),
    ...modelStateFindings,
    ...(expectedAuthorityVersionChanged ? ["EXPECTED_AUTHORITY_VERSION_CHANGED"] : []),
    ...(expectedPolicyVersionChanged ? ["EXPECTED_POLICY_VERSION_CHANGED"] : []),
    ...(clientAssertedMaterialChanges.length ? ["AGENT_ASSERTED_MATERIAL_CHANGE_REQUIRES_VERIFICATION"] : []),
    ...(materialChangeReferences.length ? ["MATERIAL_CHANGE_REFERENCE_REQUIRES_EVALUATION"] : []),
    ...(unresolvedCurrentEvidenceReferences.length ? ["CURRENT_EVIDENCE_REFERENCE_UNRESOLVED"] : []),
  ];
  const contextReviewRequired = [...contextEvidenceTypes, ...contextContradictions].some((type) =>
    /(?:MISMATCH|GAP|CONFLICT|DISAGREEMENT|UNPROVEN|INVALID|STALE|DRIFT|INCOMPLETE|UNRESOLVED|REASSESSMENT_REQUIRED|SPOOFING|INJECTION|OFFLINE|REVALIDATION_REQUIRED|UNCERTAIN|UNAVAILABLE)/.test(type),
  );
  const evidenceConflict = evidenceIndependence === "conflicting" || input.trustObject.activeContradictions.length > 0 || contextReviewRequired;
  const independenceScore = evidenceIndependence === "independently_confirmed" ? 1
    : evidenceIndependence === "multi_source" ? 0.85
      : ["single_source", "same_party_multi_system", "provider_and_operator_same_party"].includes(evidenceIndependence) ? 0.45
        : 0;
  const confidence = deriveTrustConfidence({
    evidenceCompleteness: evidenceComplete ? 1 : 0.35,
    evidenceFreshness: input.evidenceFresh ? 1 : 0.2,
    sourceIndependence: independenceScore,
    providerAgreement: evidenceConflict ? 0 : negativeEvidence ? 0.2 : 1,
    authorityCertainty: input.authorityScopeValid ? 1 : 0,
    outcomeConfirmation: 0.5,
    continuity: input.trustObject.environmentState === "verified" ? 1 : 0.25,
    unresolvedContradictions: input.trustObject.activeContradictions.length,
    evidenceReferences: input.evidence.map((item) => item.reference),
  });
  const hardDenyReasons = new Set(["AUTHORITY_REQUIREMENT_UNSATISFIED", "ENVIRONMENT_REQUIREMENT_UNSATISFIED", "SCOPE_OUTSIDE_CONTRACT", "PROVIDER_OUTSIDE_CONTRACT", "INCIDENT_THRESHOLD_REACHED", "CONTRACT_REVOKED", "AUTHORITY_REVOKED"]);
  const delegatorRevoked = contextContradictions.some((reason) => ["DELEGATOR_REVOKED", "PARENT_AUTHORITY_REVOKED"].includes(reason));
  const staleAuthorityConfirmed = authorityIntegrity?.authorizationPropagation.state === "STALE_AUTHORITY_CONFIRMED"
    || authorityIntegrity?.findings.some((finding) => finding.code === "STALE_AUTHORITY_STILL_ACTIVE") === true;
  const inactiveEntity = ["suspended", "revoked", "retired", "expired"].includes(input.operationalEntity.lifecycleState);
  const unreadyEntity = input.operationalEntity.lifecycleState !== "active";
  const highConsequenceIndependenceGap = ["high", "critical"].includes(consequence) && !["multi_source", "independently_confirmed"].includes(evidenceIndependence);
  const requestedEnforcement = input.transactionInput.managedControl?.enforcementState;
  const continuityConflict = requestedEnforcement?.runtimeObservation === "not_enforced" || requestedEnforcement?.destinationObservation === "not_enforced";
  const activeIncidentReview = input.trustObject.activeIncidents.length > 0;
  const delegatedAuthorization = input.transactionInput.managedControl?.authorization;
  const deploymentGate = deriveDeploymentGate({
    decisionType: input.transactionInput.decisionType,
    deploymentContext: input.transactionInput.deploymentContext,
    requestedAt: input.requestedAt,
    evidenceFresh: input.evidenceFresh,
    trustForecast,
    modelStateIntegrity,
  });
  const forecastRequiresReview = input.transactionInput.decisionType === "AI_DEPLOYMENT_TRUST_GATE"
    && trustForecast !== null
    && ["REVIEW_REQUIRED", "HOLD", "DO_NOT_RELEASE"].includes(trustForecast.deploymentRecommendation);
  let decision: CanonicalTransactionDecision = "ALLOW";
  if (delegatedAuthorization?.decision === "DENY" || inactiveEntity || missingAccountability || !input.authorityScopeValid || negativeEvidence || delegatorRevoked || staleAuthorityConfirmed || runtimeProvesActionIneffective || destinationProvesActionIneffective || evaluation.reasonCodes.some((reason) => hardDenyReasons.has(reason)) || evaluation.outcome === "revoked") decision = "DENY";
  else if (
    delegatedAuthorization?.decision === "REVIEW"
    || unreadyEntity
    || !evidenceComplete
    || !input.evidenceFresh
    || evidenceConflict
    || highConsequenceIndependenceGap
    || continuityConflict
    || activeIncidentReview
    || contextReviewRequired
    || expectedAuthorityVersionChanged
    || expectedPolicyVersionChanged
    || clientAssertedMaterialChanges.length > 0
    || materialChangeReferences.length > 0
    || unresolvedCurrentEvidenceReferences.length > 0
    || (humanApprovalRequired && humanApprovalState !== "CURRENT")
    || Boolean(authorityIntegrity?.findings.length)
    || forecastRequiresReview
    || (input.transactionInput.managedControl?.oversightMode === "AUTONOMOUS" && ["high", "critical"].includes(consequence))
    || deploymentGate?.reauthorizationRequired
    || ["paused", "review_required", "satisfied_with_degraded_evidence"].includes(evaluation.outcome)
  ) decision = "REVIEW";
  const modelApproval = input.trustedModelState?.approval ?? null;
  const modelApprovalRequired = input.authority.requiredEvidenceTypes.includes(MODEL_APPROVAL_EVIDENCE) || Boolean(modelApproval?.evidenceReference);
  if (modelApprovalRequired && modelApproval?.status !== "APPROVED") {
    if (modelApproval && ["REVOKED", "UNAPPROVED", "CONFLICTED"].includes(modelApproval.status)) decision = "DENY";
    else if (decision === "ALLOW") decision = "REVIEW";
  }
  const trustState: CanonicalOperationalState = decision === "ALLOW" ? "verified" : decision === "REVIEW" ? "degraded" : "suspended";
  const reasonCodes = [...new Set([
    ...(modelApprovalRequired ? [modelApproval?.reason ?? "MODEL_APPROVAL_UNKNOWN"] : []),
    ...evaluation.reasonCodes,
    ...(delegatedAuthorization?.reasonCodes ?? []),
    ...entityStateReason,
    ...(missingAccountability ? ["ACCOUNTABLE_OWNER_MISSING"] : []),
    ...(input.authority.revocationState === "revoked" ? ["AUTHORITY_REVOKED"] : []),
    ...(input.authorityScopeValid ? ["AUTHORITY_SCOPE_VALID"] : ["AUTHORITY_SCOPE_INVALID"]),
    ...(input.evidence.length ? [] : ["EVIDENCE_MISSING"]),
    ...(evidenceComplete ? ["EVIDENCE_SUFFICIENT"] : ["EVIDENCE_INSUFFICIENT"]),
    ...(input.evidenceFresh ? ["EVIDENCE_CURRENT"] : ["EVIDENCE_STALE_OR_UNAVAILABLE"]),
    ...(evidenceConflict ? ["EVIDENCE_CONFLICT"] : []),
    ...(highConsequenceIndependenceGap ? ["INDEPENDENT_EVIDENCE_REQUIRED_FOR_CONSEQUENCE"] : []),
    ...(continuityConflict ? ["RUNTIME_OR_DESTINATION_CONTINUITY_CONFLICT"] : []),
    ...(runtimeProvesActionIneffective ? ["RUNTIME_AUTHORITY_INEFFECTIVE_FOR_ACTION"] : []),
    ...(destinationProvesActionIneffective ? ["DESTINATION_AUTHORITY_INEFFECTIVE_FOR_ACTION"] : []),
    ...(staleAuthorityConfirmed ? ["STALE_AUTHORITY_CONFIRMED"] : []),
    ...(delegatorRevoked ? ["DELEGATOR_AUTHORITY_REVOKED"] : []),
    ...(activeIncidentReview ? ["ACTIVE_INCIDENT_REQUIRES_REVIEW"] : []),
    ...(negativeEvidence ? ["NEGATIVE_PROVIDER_EVIDENCE"] : []),
    ...contextContradictions,
    ...(humanApprovalState === "MISSING" ? ["REQUIRED_HUMAN_APPROVAL_MISSING"] : []),
    ...(humanApprovalState === "STALE" ? ["REQUIRED_HUMAN_APPROVAL_STALE"] : []),
    ...(humanApprovalState === "AGENT_ASSERTED" ? ["AGENT_ASSERTED_APPROVAL_NOT_AUTHORITATIVE"] : []),
    ...(input.previous?.decision === "ALLOW" ? ["PREVIOUS_ALLOW_NOT_STANDING_AUTHORIZATION"] : []),
    "CURRENT_CONDITIONS_REEVALUATED",
    ...(input.transactionInput.managedControl?.oversightMode ? [`OVERSIGHT_${input.transactionInput.managedControl.oversightMode}`] : []),
    ...(deploymentGate?.reauthorizationRequired ? ["REAUTHORIZATION_REQUIRED"] : []),
    ...(deploymentGate?.assuranceFreshness === "ASSURANCE_INVALIDATED_BY_CHANGE" ? ["ASSURANCE_INVALIDATED_BY_CHANGE"] : []),
    ...(trustForecast ? [`TRUST_FORECAST_${trustForecast.state}`, `TRUST_FORECAST_RECOMMENDS_${trustForecast.deploymentRecommendation}`] : []),
    ...(forecastRequiresReview ? ["TRUST_FORECAST_REQUIRES_CANONICAL_REVIEW"] : []),
    `ADAPTIVE_VERIFICATION_DEPTH_${trustTwin.adaptiveVerification.requiredVerificationDepth}`,
    `ADAPTIVE_VERIFICATION_STATUS_${trustTwin.adaptiveVerification.verificationStatus}`,
    ...(trustTwin.adaptiveVerification.trustGap.exists ? ["TRUST_GAP_OPEN", ...trustTwin.adaptiveVerification.missingEvidence.map((item) => `MISSING_${item}`)] : []),
    ...(modelStateIntegrity ? [`MODEL_INTEGRITY_${modelStateIntegrity.modelIntegrityState}`, ...modelStateIntegrity.findings.map((item) => item.code)] : []),
    `CONSEQUENCE_${consequence.toUpperCase()}`,
    `CONCLUSION_CONFIDENCE_${confidence.level}`,
  ])].sort();
  const changedConditions = [
    ...conditionChanges(input.previous, evidenceDigest, input.authority.contractId, currentAuthorityVersion, input.policy.version),
    ...(clientAssertedMaterialChanges.length ? ["CLIENT_REPORTED_MATERIAL_CHANGE"] : []),
    ...(authorityIntegrity?.trustMemoryEvents.length ? ["AUTHORITY_INTEGRITY_MATERIAL_EVENT"] : []),
    ...(trustForecast?.trustMemoryEvents.length ? ["TRUST_FORECAST_MATERIAL_EVENT"] : []),
    ...(trustTwin.trustMemoryEvents.length ? ["TRUST_TWIN_MATERIAL_EVENT"] : []),
    ...(trustTwin.adaptiveVerification.trustMemoryEvents.length ? ["ADAPTIVE_VERIFICATION_MATERIAL_EVENT"] : []),
    ...(modelStateIntegrity?.trustMemoryEvents.length ? ["MODEL_STATE_INTEGRITY_MATERIAL_EVENT"] : []),
  ];
  const materialChange = !input.previous || input.previous.trustState !== trustState || changedConditions.length > 0;
  const transactionId = deterministicUuid({ enterpriseId: input.tenant.id, idempotencyKey: input.transactionInput.idempotencyKey });
  const decisionEnvelope = createDecisionEnvelope({
    enterpriseId: input.tenant.id,
    subject: input.trustObject.subject,
    workflow: input.authority.workflow,
    decisionType: "scope",
    outcome: decision,
    trustState,
    reasonCodes,
    evidenceReferences: [...evidenceReferences, ...authorityEvidenceReferences],
    policyId: input.policy.id,
    policyVersion: input.policy.version,
    evaluator: "canonical_trust_transaction",
    evaluatorVersion: "1.0.0",
    actorOrSystemAuthority: input.actor.authority,
    humanReviewRequired: decision === "REVIEW",
    createdAt: input.requestedAt,
    supersededDecisionId: null,
    correlationId: input.correlationId,
    legalDecisionReference: null,
  });
  const enforcementState: EnforcementChain = {
    policyDecision: decision,
    controlOwnerApproval: null,
    operatorRequest: null,
    technologyProviderRequest: null,
    providerAcknowledgement: null,
    providerEnforcementClaim: null,
    runtimeObservation: null,
    destinationObservation: null,
    businessOutcome: null,
    ...input.transactionInput.managedControl?.enforcementState,
  };
  const deploymentAssuranceEvidence = Array.isArray(input.transactionInput.deploymentContext?.assuranceEvidence)
    ? input.transactionInput.deploymentContext!.assuranceEvidence.map((item) => normalizeProviderNeutralEvidence({
        providerId: item.providerKey || "external_unattributed",
        providerName: item.providerKey || "assurance_provider",
        evidenceType: "AI_BEHAVIOR_ASSESSMENT",
        observedAt: item.occurredAt || input.requestedAt,
        outcome: "PASSED",
        evidenceDigest: item.evidenceDigest,
        correlationId: item.assessmentId,
        providerClass: "AI_ASSURANCE_PROVIDER",
        providerKey: item.providerKey,
        environment: item.environment,
        scope: item.scope,
        modelVersion: item.modelVersion,
        permissionContext: item.permissionContext,
        assurance: item.assurance,
        confidence: item.confidence,
        findingReferences: item.findingReferences,
        retestReference: item.retestReference,
      }))
    : [];
  const providerNeutralEvidence = [
    ...input.evidence.map((item) => normalizeProviderNeutralEvidence({
      providerId: item.providerId,
      providerName: item.providerId.replace(/_/g, " "),
      evidenceType: item.type,
      observedAt: item.observedAt,
      outcome: item.outcome,
      evidenceDigest: item.sourceDigest,
      correlationId: item.correlationId,
      providerClass: item.sourceClassification === "identity_provider_asserted" ? "IDENTITY_PROVIDER" : undefined,
      providerKey: item.providerId,
      evidenceContext: item.normalizedEvidence ?? null,
    })),
    ...deploymentAssuranceEvidence,
    ...(input.transactionInput.managedControl?.contextEvidence ?? []).map((item) => normalizeProviderNeutralEvidence({
      providerId: item.providerKey,
      providerName: item.providerKey.replace(/[_-]/g, " "),
      evidenceType: item.evidenceType,
      observedAt: item.observedAt,
      outcome: item.outcome,
      evidenceDigest: item.evidenceDigest,
      providerClass: item.providerClass,
      providerKey: item.providerKey,
      evidenceContext: item.metadata ?? null,
    })),
    ...(authorityIntegrity?.providerNeutralEvidence ?? []).map((item) => normalizeProviderNeutralEvidence({
      providerId: item.providerId,
      providerName: item.providerId.replace(/[_-]/g, " "),
      evidenceType: item.evidenceType,
      observedAt: item.observedAt,
      outcome: item.outcome,
      evidenceDigest: item.evidenceDigest,
      providerClass: "APPLICATION_SIGNAL",
      providerKey: item.providerId,
      evidenceContext: item.metadata,
    })),
    ...(trustForecast?.providerNeutralEvidence ?? []).map((item) => normalizeProviderNeutralEvidence({
      providerId: item.providerId,
      providerName: item.providerId.replace(/[_-]/g, " "),
      evidenceType: item.evidenceType,
      observedAt: item.observedAt,
      outcome: item.outcome,
      evidenceDigest: item.evidenceDigest,
      providerClass: "APPLICATION_SIGNAL",
      providerKey: item.providerId,
      evidenceContext: item.metadata,
    })),
    ...(modelStateIntegrity?.providerNeutralEvidence ?? []),
  ];
  const requestedExecutionStages = input.transactionInput.managedControl?.executionStages ?? [];
  const executionContinuity: ExecutionContinuityRecord[] = [
    { stage: "INTENDED_ACTION", status: "observed", occurredAt: input.transactionInput.managedControl?.humanIntent?.status === "provided" ? input.requestedAt : null, evidenceReference: input.transactionInput.managedControl?.humanIntent?.reference ?? null },
    { stage: "REQUESTED_ACTION", status: "observed", occurredAt: input.requestedAt, evidenceReference: `transaction:${transactionId}` },
    { stage: "AUTHORIZED_ACTION", status: decision === "ALLOW" ? "observed" : "not_applicable", occurredAt: decision === "ALLOW" ? input.requestedAt : null, evidenceReference: decision === "ALLOW" ? `decision:${decisionEnvelope.decisionId}` : null },
    ...requestedExecutionStages.filter((item) => !["INTENDED_ACTION", "REQUESTED_ACTION", "AUTHORIZED_ACTION"].includes(item.stage)),
  ];
  const continuitySignals = deriveContinuitySignals({
    decision,
    consequence,
    authority: input.authority,
    evidenceFresh: input.evidenceFresh,
    trustObject: input.trustObject,
    responsibilityLineage,
    transactionInput: input.transactionInput,
    providerNeutralEvidence,
  });
  const consequenceTime = {
    modelVersion: "1.0" as const,
    evaluatedAt: input.requestedAt,
    agentIdentityReference: input.operationalEntity.entityId,
    authority: {
      reference: input.authority.contractId,
      version: currentAuthorityVersion,
      issuedAt: input.authority.issuedAt,
      expiresAt: input.authority.expiresAt,
      revocationState: input.authority.revocationState,
      scopeValid: input.authorityScopeValid,
    },
    delegationLineage: [input.authority.contractId, ...authorityEvidenceReferences.map((reference) => `${reference.type}:${reference.id}`)],
    intent: {
      reference: input.transactionInput.decisionContext?.intentReference ?? null,
      action: input.transactionInput.action.type,
      target: input.transactionInput.action.resource,
      purpose: input.transactionInput.action.purpose,
      environment: input.transactionInput.action.environment,
      requestDigest: input.transactionInput.action.payloadDigest,
    },
    currentConditions: {
      identityAssurance: identityEvidenceFresh ? "CURRENT" as const : "STALE_OR_UNAVAILABLE" as const,
      evidenceComplete,
      evidenceFresh: input.evidenceFresh,
      evidenceReferences: input.evidence.map((item) => item.reference),
      policyReference: input.policy.id,
      policyVersion: input.policy.version,
      runtimeAuthorityEvidenceReference: authorityIntegrity?.receiptSummary.runtimeAuthorityEvidenceReference ?? null,
      runtimeAuthorityState: runtimeAuthority?.runtimeState ?? null,
      destinationAuthorityEvidenceReference: authorityIntegrity?.receiptSummary.destinationAuthorityEvidenceReference ?? null,
      destinationAuthorityState: runtimeAuthority?.destinationState ?? null,
      authorizationPropagationState: authorityIntegrity?.authorizationPropagation.state ?? null,
      materialChanges: [...new Set([
        ...changedConditions,
        ...(input.transactionInput.deploymentContext?.materialChanges ?? []),
        ...clientAssertedMaterialChanges,
        ...contextContradictions,
      ])],
      materialChangeReferences: [...new Set(materialChangeReferences)],
      humanApprovalRequired,
      humanApprovalState,
      humanApprovalReference: humanIntent?.reference ?? null,
    },
    consequence,
    canonicalDecision: decision,
    reasonCodes,
    previousEvaluation: input.previous ? {
      transactionId: input.previous.transactionId,
      decision: input.previous.decision,
      evaluatedAt: input.previous.requestedAt ?? null,
      authorityReference: input.previous.authorityReference,
      authorityVersion: input.previous.authorityVersion ?? null,
      policyVersion: input.previous.policyVersion,
      consequence: input.previous.consequence ?? null,
    } : null,
    decisionDiffersFromPrevious: Boolean(input.previous && input.previous.decision !== decision),
    previousAllowStandingAuthorization: false as const,
  };
  const decisionTimeSnapshot = createDecisionTimeSnapshot({
    frozenAt: input.requestedAt,
    operationalEntityVersion: input.operationalEntity.canonicalDigest,
    externalIdentityReferences: input.operationalEntity.externalIdentityReferences,
    accountableHuman: input.operationalEntity.accountableOwnerId,
    authorityLineageReferences: [input.authority.contractId, ...authorityEvidenceReferences.map((reference) => `${reference.type}:${reference.id}`)],
    responsibilityLineage,
    providerHealth: input.transactionInput.managedControl?.providerHealth ?? Object.fromEntries(input.evidence.map((item) => [item.providerId, "evidence_received"])),
    providerEvidence: managedEvidence,
    evidenceIndependence,
    policyVersion: `${input.policy.id}:${input.policy.version}`,
    configurationRulesetDigest: input.transactionInput.managedControl?.configurationRulesetDigest ?? input.policy.policyHash,
    enforcementState,
    contradictions: input.transactionInput.managedControl?.contradictions ?? input.trustObject.activeContradictions.map((item) => item.id),
    activeIncidentReferences: input.trustObject.activeIncidents.map((item) => item.id),
    consequence,
    confidenceInConclusion: confidence.level,
    decisionDigest: decisionEnvelope.deterministicDigest,
    authorityIntegrity,
    trustForecast,
    trustTwin,
    sentinelTrustBrief,
    modelStateIntegrity,
    consequenceTime,
    reviewerState: input.transactionInput.managedControl?.reviewerState ?? (decision === "REVIEW" ? "required" : "not_required"),
    modelApproval,
  });
  const decisionOutcomeReview = normalizeDecisionOutcomeReview({
    review: input.transactionInput.decisionOutcomeReview,
    decision,
    policyVersion: input.policy.version,
    reasonCodes,
  });
  return {
    transactionId,
    enterpriseId: input.tenant.id,
    actorId: input.actor.id,
    actorType: input.actor.type,
    operationalEntityId: input.operationalEntity.entityId,
    accountableOwnerId: input.operationalEntity.accountableOwnerId,
    entityType: input.operationalEntity.entityType,
    entityLifecycleState: input.operationalEntity.lifecycleState,
    trustObject: input.transactionInput.trustObject,
    workflowId: input.authority.workflowId,
    action: input.transactionInput.action,
    idempotencyKey: input.transactionInput.idempotencyKey,
    correlationId: input.correlationId,
    requestedAt: input.requestedAt,
    decision,
    trustState,
    decisionEnvelope,
    decisionReference: decisionEnvelope.decisionId,
    authorityReference: input.authority.contractId,
    authorityVersion: currentAuthorityVersion,
    authorityEvidenceReferences,
    policy: input.policy,
    evidence: input.evidence,
    evidenceDigest,
    evidenceComplete,
    evidenceFresh: input.evidenceFresh,
    evidenceReferences: [...evidenceReferences, ...authorityEvidenceReferences],
    reasonCodes,
    consequence,
    confidenceInConclusion: confidence.level,
    timestamp: input.requestedAt,
    digest: decisionEnvelope.deterministicDigest,
    previousTransactionId: input.previous?.transactionId ?? null,
    changedConditions,
    materialChange,
    responsibilityLineage,
    evidenceIndependence,
    decisionTimeSnapshot,
    continuitySignals,
    providerNeutralEvidence,
    deploymentGate,
    executionContinuity,
    decisionOutcomeReview,
    authorityIntegrity,
    authorityEvidenceSummary: authorityIntegrity?.receiptSummary ?? null,
    trustForecast,
    trustTwin,
    adaptiveVerification: trustTwin.adaptiveVerification,
    sentinelTrustBrief,
    modelStateIntegrity,
  };
}

export async function persistDecision(dependencies: CanonicalTrustTransactionDependencies, record: CanonicalDecisionRecord) { return dependencies.persistDecision(record); }
export async function extendEvidenceGraph(dependencies: CanonicalTrustTransactionDependencies, record: PersistedCanonicalDecision) { return dependencies.extendEvidenceGraph(record); }
export async function appendReplay(dependencies: CanonicalTrustTransactionDependencies, record: PersistedCanonicalDecision) { return dependencies.appendReplay(record); }
export async function emitMaterialTrustMemory(dependencies: CanonicalTrustTransactionDependencies, record: PersistedCanonicalDecision) { return record.materialChange ? dependencies.emitTrustMemory(record) : null; }
export async function requestExternalExecutionIfAllowed(dependencies: CanonicalTrustTransactionDependencies, record: PersistedCanonicalDecision) {
  if (record.decision !== "ALLOW") return { configured: false, requestReference: null, acknowledgement: null, outcome: null } satisfies ExternalExecutionResult;
  try {
    return await dependencies.requestExternalExecution(record);
  } catch (error) {
    // Persistence failures remain failures. An executor exception does not establish
    // whether a destination committed; retain UNKNOWN rather than infer an effect.
    if (error && typeof error === "object" && "code" in error && error.code === "TRUST_TRANSACTION_PERSISTENCE_FAILED") throw error;
    return {
      configured: null,
      requestReference: null,
      acknowledgement: null,
      outcome: { state: "UNKNOWN", externalReference: null, occurredAt: new Date().toISOString(), reason: "The executor returned no attempt or outcome evidence." },
    } satisfies ExternalExecutionResult;
  }
}
export async function recordExternalAcknowledgement(dependencies: CanonicalTrustTransactionDependencies, record: PersistedCanonicalDecision, result: ExternalExecutionResult) {
  return result.acknowledgement ? dependencies.recordExternalAcknowledgement(record, result.acknowledgement) : null;
}
export async function recordExternalOutcome(dependencies: CanonicalTrustTransactionDependencies, record: PersistedCanonicalDecision, result: ExternalExecutionResult) {
  if (record.decision !== "ALLOW" || result.configured === false) return null;
  const outcome = result.outcome ?? { state: "UNKNOWN" as const, externalReference: null, occurredAt: new Date().toISOString(), reason: "The relay acknowledged no final outcome." };
  return dependencies.recordExternalOutcome(record, outcome);
}

export function returnSafeTransactionReceipt(input: {
  context: TransactionContext;
  persisted: PersistedCanonicalDecision;
  evidenceGraphReference: string;
  replayReference: string;
  trustMemoryReference: string | null;
  external: ExternalExecutionResult;
  acknowledgementReference: string | null;
  outcomeReference: string | null;
}): SafeCanonicalTransactionReceipt {
  const { persisted, context } = input;
  const outcome = persisted.decision !== "ALLOW" ? "NOT_REQUESTED" : input.external.configured === false ? "NOT_CONFIGURED" : input.external.outcome?.state ?? "UNKNOWN";
  const executionContinuity = [...persisted.executionContinuity];
  if (input.external.configured === true && input.external.requestReference) executionContinuity.push({ stage: "COMMAND_SENT", status: "asserted", occurredAt: persisted.timestamp, evidenceReference: input.external.requestReference });
  if (input.acknowledgementReference) executionContinuity.push({ stage: "COMMAND_ACKNOWLEDGED", status: "observed", occurredAt: input.external.acknowledgement?.acknowledgedAt ?? persisted.timestamp, evidenceReference: input.acknowledgementReference });
  // Relay outcomes are provider assertions. Verified destination observations retain their own records.
  if (input.external.outcome?.state === "SUCCEEDED") executionContinuity.push({ stage: "ACTION_EXECUTED", status: "asserted", occurredAt: input.external.outcome.occurredAt, evidenceReference: input.outcomeReference });
  if (input.outcomeReference) executionContinuity.push({ stage: "CONSEQUENCE_OBSERVED", status: outcome === "UNKNOWN" ? "missing" : "asserted", occurredAt: input.external.outcome?.occurredAt ?? null, evidenceReference: input.outcomeReference });
  return {
    transactionId: persisted.transactionId,
    correlationId: persisted.correlationId,
    enterpriseId: persisted.enterpriseId,
    operationalEntityId: persisted.operationalEntityId,
    accountableOwnerId: persisted.accountableOwnerId,
    entityType: persisted.entityType,
    entityLifecycleState: persisted.entityLifecycleState,
    actor: { id: context.actor.id, type: context.actor.type },
    trustObject: persisted.trustObject,
    action: { type: persisted.action.type, purpose: persisted.action.purpose, resource: persisted.action.resource, environment: persisted.action.environment, requestDigest: persisted.action.payloadDigest },
    decision: persisted.decision,
    trustState: persisted.trustState,
    reasonCodes: persisted.reasonCodes,
    evidence: persisted.evidence.map((item) => ({ reference: item.reference, type: item.type, providerId: item.providerId, providerEventId: item.providerEventId, sourceDigest: item.sourceDigest, outcome: item.outcome, observedAt: item.observedAt, expiresAt: item.expiresAt })),
    evidenceComplete: persisted.evidenceComplete,
    evidenceFresh: persisted.evidenceFresh,
    evidenceReferences: persisted.evidenceReferences,
    authorityReference: persisted.authorityReference,
    authorityVersion: persisted.authorityVersion,
    authorityLineageReferences: persisted.authorityEvidenceReferences,
    policy: { id: persisted.policy.id, version: persisted.policy.version, hash: persisted.policy.policyHash },
    decisionReference: persisted.decisionReference,
    evidenceGraphReference: input.evidenceGraphReference,
    replayReference: input.replayReference,
    trustMemoryReference: input.trustMemoryReference,
    materialChange: persisted.materialChange,
    changedConditions: persisted.changedConditions,
    responsibilityLineage: persisted.responsibilityLineage,
    evidenceIndependence: persisted.evidenceIndependence,
    decisionTimeSnapshot: persisted.decisionTimeSnapshot,
    continuitySignals: persisted.continuitySignals,
    providerNeutralEvidence: persisted.providerNeutralEvidence,
    deploymentGate: persisted.deploymentGate,
    executionContinuity,
    decisionOutcomeReview: persisted.decisionOutcomeReview,
    authorityIntegrity: persisted.authorityIntegrity,
    authorityEvidenceSummary: persisted.authorityEvidenceSummary,
    trustForecast: persisted.trustForecast,
    trustTwin: persisted.trustTwin,
    adaptiveVerification: persisted.adaptiveVerification,
    sentinelTrustBrief: persisted.sentinelTrustBrief,
    modelStateIntegrity: persisted.modelStateIntegrity,
    consequence: persisted.consequence,
    confidenceInConclusion: persisted.confidenceInConclusion,
    timestamp: persisted.timestamp,
    digest: persisted.digest,
    externalExecution: {
      requested: persisted.decision === "ALLOW" && input.external.configured === true && Boolean(input.external.requestReference),
      requestReference: input.external.requestReference,
      acknowledgementReference: input.acknowledgementReference,
      outcomeReference: input.outcomeReference,
      outcome,
    },
    historyUrl: `/trust/transactions/${persisted.transactionId}`,
    idempotentReplay: persisted.persistenceStatus === "DUPLICATE",
  };
}

function assertCompleteReceiptLineage(receipt: Pick<SafeCanonicalTransactionReceipt, "evidenceGraphReference" | "replayReference" | "trustMemoryReference" | "materialChange">) {
  if (!receipt.evidenceGraphReference?.trim() || !receipt.replayReference?.trim()
    || (receipt.materialChange && !receipt.trustMemoryReference?.trim())) {
    throw Object.assign(new Error("Canonical receipt lineage is not complete."), {
      code: "CANONICAL_RECEIPT_INCOMPLETE", status: 503,
    });
  }
}

export async function executeCanonicalTrustTransaction(input: CanonicalTrustTransactionInput, dependencies: CanonicalTrustTransactionDependencies): Promise<SafeCanonicalTransactionReceipt> {
  assertInput(input);
  const actor = await authenticateActor(dependencies);
  const tenant = await resolveTenantFromSession(dependencies, actor);
  const previousReceipt = await dependencies.findByIdempotency(tenant.id, input.idempotencyKey);
  if (previousReceipt) {
    if (!isSameIdempotentRequest(previousReceipt, input, actor)) {
      throw new TypeError("The idempotency key is already bound to a different canonical request.");
    }
    assertCompleteReceiptLineage(previousReceipt);
    return { ...previousReceipt, idempotentReplay: true };
  }
  const requestedAt = input.requestedAt ?? new Date().toISOString();
  let operationalEntity: OperationalEntity | null = dependencies.resolveOperationalEntity
    ? await dependencies.resolveOperationalEntity(tenant.id, {
        requestedEntityId: input.operationalEntityId ?? input.trustObject.subjectId,
        legacyHumanId: null,
        agentId: null,
        serviceIdentity: null,
        deviceIdentity: null,
        trustObjectReference: input.trustObject.subjectId,
        tenantId: tenant.id,
        knownEntities: [],
      })
    : null;
  const trustObject = await resolveTrustObject(dependencies, tenant, input);
  operationalEntity ??= createOperationalEntity({
        entityId: input.operationalEntityId ?? input.trustObject.subjectId,
        enterpriseId: tenant.id,
        entityType: input.trustObject.subjectType === "ai_agent" ? "ai_agent" : "other_governed_entity",
        displayReference: input.trustObject.subjectId,
        canonicalTrustObjectId: input.trustObject.subjectId,
        lifecycleState: "active",
        accountableOwnerId: actor.id,
        organizationReference: "legacy_unresolved",
        providerReferences: [],
        identityProfileReference: input.trustObject.subjectId,
        currentAuthorityReferences: ["resolved_by_canonical_transaction"],
        environmentReferences: [input.action.environment],
        workflowReferences: [input.action.type],
        currentTrustState: trustObject.trustState,
        currentEvidenceState: trustObject.evidenceCompleteness,
        currentConsequenceClassification: "unknown",
        canonicalDigest: hashCanonical([input.trustObject.subjectId, input.action.type]),
      });
  const entityCanCollectEvidence = operationalEntity.lifecycleState === "active"
    && Boolean(operationalEntity.accountableOwnerId)
    && operationalEntity.accountableOwnerId !== "legacy_unresolved";
  let evidence: StoredProviderEvidence[] = [];
  if (entityCanCollectEvidence) {
    try {
      evidence = await collectConfiguredEvidence(dependencies, tenant, trustObject, input);
    } catch (error) {
      // Storage/integrity errors cannot be turned into successful persistence.
      if (error && typeof error === "object" && "code" in error
        && error.code === "TRUST_TRANSACTION_PERSISTENCE_FAILED") throw error;
      const timedOut = error instanceof Error && /timeout|timed out/i.test(`${error.name} ${error.message}`);
      const reason = timedOut ? "PROVIDER_EVIDENCE_COLLECTION_TIMEOUT_UNAVAILABLE" : "PROVIDER_EVIDENCE_COLLECTION_UNAVAILABLE";
      // Keep failure evidence in the existing canonical/Replay path. No exception
      // text, provider response, credential or fabricated positive evidence is kept.
      input = {
        ...input,
        managedControl: {
          ...input.managedControl,
          contradictions: [...new Set([...(input.managedControl?.contradictions ?? []), reason])],
          contextEvidence: [
            ...(input.managedControl?.contextEvidence ?? []),
            {
              providerClass: "CANONICAL_EVIDENCE_COLLECTION",
              providerKey: "configured-evidence",
              evidenceType: reason,
              observedAt: requestedAt,
              outcome: "UNKNOWN",
              evidenceDigest: hashCanonical({ stage: "evidence_collection", reason }),
              metadata: { stage: "evidence_collection", reason, authorizationReachedAtFailure: false, executionAttemptedAtFailure: false },
            },
          ],
        },
      };
    }
  }
  const decisionEligibleEvidence = evidence.filter((item) => !["agent_asserted", "unconfirmed"].includes(item.sourceClassification ?? "provider_asserted"));
  const providerEvidenceFresh = validateEvidenceFreshness(decisionEligibleEvidence, 86_400, requestedAt);
  const authority = await resolveAuthority(dependencies, tenant, trustObject);
  const boundaryContext = input.managedControl?.externalEffectBoundary;
  if (boundaryContext && boundaryContext.target !== input.action.resource) throw new TypeError("EXTERNAL_EFFECT_TARGET_MISMATCH");
  const boundary = boundaryContext
    ? evaluateExternalEffectBoundary({
        tenantId: authority.enterpriseId,
        agentId: input.operationalEntityId ?? input.trustObject.subjectId,
        declaredTask: authority.authorizedObjective,
        permittedEnvironments: authority.authorityScope?.environments ?? [],
        permittedTargets: authority.authorityScope?.permittedTargets ?? [],
        permittedActions: authority.authorityScope?.permittedActions ?? authority.permittedScope,
        permittedExternalEffects: authority.requiredAuthority
          .filter((value): value is string => value.startsWith("external_effect:"))
          .map((value) => value.slice("external_effect:".length) as ExternalEffectKind),
        permittedCredentialReferences: authority.requiredAuthority
          .filter((value): value is string => value.startsWith("credential:")),
        permittedExternalChannels: authority.requiredAuthority
          .filter((value): value is string => value.startsWith("channel:")),
      }, {
        tenantId: tenant.id,
        agentId: input.operationalEntityId ?? input.trustObject.subjectId,
        target: boundaryContext.target,
        action: input.action.type,
        environment: input.action.environment,
        externalEffect: boundaryContext.externalEffect,
        credentialReference: boundaryContext.credentialReference,
        externalChannel: boundaryContext.externalChannel,
      })
    : null;
  const purposeLineage = evaluatePurposeLineage({
    authorityObjective: authority.authorizedObjective,
    actionPurpose: input.action.purpose,
    context: input.managedControl?.purposeLineage,
  });
  const managedControl = boundary
    ? {
        ...input.managedControl,
        authorization: {
          decision: input.managedControl?.authorization?.decision === "DENY" || boundary.decision === "DENY" || purposeLineage?.decision === "DENY"
            ? "DENY" as const
            : input.managedControl?.authorization?.decision === "REVIEW" || boundary.decision === "REVIEW" || purposeLineage?.decision === "REVIEW"
              ? "REVIEW" as const
              : "ALLOW" as const,
          reasonCodes: [...new Set([...(input.managedControl?.authorization?.reasonCodes ?? []), ...boundary.reasonCodes, ...(purposeLineage?.reasonCodes ?? [])])],
        },
        contextEvidence: [
          ...(input.managedControl?.contextEvidence ?? []),
          {
            providerClass: "AUTHORITY_GRAPH",
            providerKey: authority.contractId,
            evidenceType: "EXTERNAL_EFFECT_BOUNDARY",
            observedAt: requestedAt,
            outcome: boundary.decision,
            evidenceDigest: hashCanonical({ boundaryContext, boundary }),
            metadata: { reasonCodes: boundary.reasonCodes, target: boundaryContext!.target, externalEffect: boundaryContext!.externalEffect },
          },
          ...(purposeLineage ? [{
            providerClass: "PURPOSE_LINEAGE",
            providerKey: "canonical_purpose_evaluator",
            evidenceType: "PURPOSE_LINEAGE",
            observedAt: requestedAt,
            outcome: purposeLineage.decision,
            evidenceDigest: hashCanonical({ purposeLineage, purposeContext: input.managedControl?.purposeLineage }),
            metadata: { purposeLineage, purposeContext: input.managedControl?.purposeLineage },
          }] : []),
        ],
      }
    : purposeLineage
      ? {
          ...input.managedControl,
          authorization: {
            decision: input.managedControl?.authorization?.decision === "DENY" || purposeLineage.decision === "DENY"
              ? "DENY" as const
              : input.managedControl?.authorization?.decision === "REVIEW" || purposeLineage.decision === "REVIEW"
                ? "REVIEW" as const
                : "ALLOW" as const,
            reasonCodes: [...new Set([...(input.managedControl?.authorization?.reasonCodes ?? []), ...purposeLineage.reasonCodes])],
          },
          contextEvidence: [
            ...(input.managedControl?.contextEvidence ?? []),
            {
              providerClass: "PURPOSE_LINEAGE",
              providerKey: "canonical_purpose_evaluator",
              evidenceType: "PURPOSE_LINEAGE",
              observedAt: requestedAt,
              outcome: purposeLineage.decision,
              evidenceDigest: hashCanonical({ purposeLineage, purposeContext: input.managedControl?.purposeLineage }),
              metadata: { purposeLineage, purposeContext: input.managedControl?.purposeLineage },
            },
          ],
        }
      : input.managedControl;
  const evidenceFresh = providerEvidenceFresh && validateEvidenceFreshness(decisionEligibleEvidence, authority.maximumEvidenceAgeSeconds, requestedAt);
  const authorityScopeValid = validateAuthorityScope(authority, input, requestedAt);
  const policy = await resolvePolicyVersion(dependencies, tenant, authority, requestedAt);
  const previous = await dependencies.loadPreviousTransaction(tenant.id, input.previousTransactionId);
  const correlationId = input.correlationId ?? crypto.randomUUID();
  const trustedModelState = await dependencies.loadTrustedModelState?.({ enterpriseId: tenant.id, agentId: operationalEntity.entityId, environment: input.action.environment, evaluatedAt: requestedAt });
  const record = evaluateCanonicalTrustDecision({ tenant, actor, operationalEntity, trustObject, authority, policy, evidence, evidenceFresh, authorityScopeValid, previous, transactionInput: managedControl ? { ...input, managedControl } : input, requestedAt, correlationId, trustedModelState });
  const context: TransactionContext = { input, actor, tenant, operationalEntity, trustObject, authority, policy, evidence, evidenceFresh, authorityScopeValid, previous, record };
  const persisted = await persistDecision(dependencies, record);
  if (persisted.persistenceStatus === "DUPLICATE") {
    const concurrentReceipt = await dependencies.findByIdempotency(tenant.id, input.idempotencyKey);
    if (!concurrentReceipt) throw new Error("IDEMPOTENT_TRANSACTION_RECEIPT_UNAVAILABLE");
    if (!isSameIdempotentRequest(concurrentReceipt, input, actor)) {
      throw new TypeError("The idempotency key is already bound to a different canonical request.");
    }
    assertCompleteReceiptLineage(concurrentReceipt);
    return { ...concurrentReceipt, idempotentReplay: true };
  }
  const evidenceGraphReference = await extendEvidenceGraph(dependencies, persisted);
  const replayReference = await appendReplay(dependencies, persisted);
  const trustMemoryReference = await emitMaterialTrustMemory(dependencies, persisted);
  assertCompleteReceiptLineage({ evidenceGraphReference, replayReference, trustMemoryReference, materialChange: persisted.materialChange });
  const external = await requestExternalExecutionIfAllowed(dependencies, persisted);
  const acknowledgementReference = await recordExternalAcknowledgement(dependencies, persisted, external);
  const outcomeReference = await recordExternalOutcome(dependencies, persisted, external);
  return returnSafeTransactionReceipt({ context, persisted, evidenceGraphReference, replayReference, trustMemoryReference, external, acknowledgementReference, outcomeReference });
}
