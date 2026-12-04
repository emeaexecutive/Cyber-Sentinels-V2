import { hashCanonical } from "../../src/lib/trust-core/hash.ts";
import type { SwarmEvent } from "./containment.ts";

const modelBudgetEventKinds = new Set(["SOC_MODEL_BUDGET_RESERVED", "SOC_MODEL_BUDGET_UNKNOWN", "SOC_MODEL_BUDGET_RECONCILED", "SOC_MODEL_BUDGET_DENIED"]);

/** Recover old budget receipts through their causal alert, without rewriting
 * signed journal events or treating an alert digest as an entity identifier. */
export function budgetProjectionEntity(event: SwarmEvent, journal: SwarmEvent[]): string | undefined {
  if (!modelBudgetEventKinds.has(event.kind)) return undefined;
  const valid = (candidate: SwarmEvent) => { const { digest, ...body } = candidate; return candidate.tenantId === event.tenantId && candidate.sequence <= event.sequence && digest === hashCanonical(body); };
  if (!valid(event)) throw Error("SOC_MODEL_BUDGET_PROJECTION_BINDING");
  const reservation = typeof event.details.reservationDigest === "string"
    ? journal.find(e => e.digest === event.details.reservationDigest && e.kind === "SOC_MODEL_BUDGET_RESERVED" && valid(e)) : event;
  if (!reservation) throw Error("SOC_MODEL_BUDGET_PROJECTION_BINDING");
  const investigationId = reservation.details.investigationId ?? reservation.subjectId;
  const alert = journal.find(e => e.kind === "SOC_ALERT" && e.digest === investigationId && valid(e));
  const entityId = alert?.details.canonicalEntityId ?? alert?.details.entityId;
  if (typeof entityId !== "string" || !entityId.trim() || entityId.length > 240 || entityId === event.tenantId
    || event.details.canonicalEntityId !== undefined && event.details.canonicalEntityId !== entityId
    || reservation.details.canonicalEntityId !== undefined && reservation.details.canonicalEntityId !== entityId) throw Error("SOC_MODEL_BUDGET_PROJECTION_BINDING");
  return entityId;
}

const warningCorrelatedEventKinds = new Set([
  "WATCHTOWER_WARNING",
  "CHIRIVETA_REVIEW",
  "SOC_ALERT",
  "SOC_INVESTIGATION",
  "SOC_MODEL_RUN",
  "SOC_ASSESSMENT",
  "SOC_RESPONSE",
  "SOC_FEEDBACK",
  "SOC_FAILURE",
]);

/** Project into existing canonical Replay/Memory tables; the journal remains the causal source. */
export async function projectSwarmReceipt(
  event: SwarmEvent,
  persist: (table: "operational_entity_native_replay_events" | "trust_memory_index", row: Record<string, unknown>) => Promise<void>,
  recoveredBudgetEntity?: string,
) {
  const { digest, ...body } = event;
  if (digest !== hashCanonical(body)) throw new Error("SWARM_PROJECTION_INTEGRITY");
  const warningCorrelated = warningCorrelatedEventKinds.has(event.kind);
  const budgetCorrelated = modelBudgetEventKinds.has(event.kind);
  if (budgetCorrelated && typeof (event.details.canonicalEntityId ?? recoveredBudgetEntity) !== "string") throw Error("SOC_MODEL_BUDGET_PROJECTION_BINDING");
  if (budgetCorrelated && recoveredBudgetEntity && event.details.canonicalEntityId !== undefined && event.details.canonicalEntityId !== recoveredBudgetEntity) throw Error("SOC_MODEL_BUDGET_PROJECTION_BINDING");
  const targets = warningCorrelated || budgetCorrelated ? [event.details.canonicalEntityId ?? recoveredBudgetEntity] : Array.isArray(event.details.affected) ? event.details.affected
    : Array.isArray(event.details.unexpectedTerminationAlerts) ? event.details.unexpectedTerminationAlerts : [event.subjectId];
  const subjects = new Set<string>();
  for (const target of targets) {
    if (typeof target !== "string" || !target.trim() || target === event.tenantId) continue;
    subjects.add(target);
  }
  if (warningCorrelated && subjects.size === 0) return { projected: 0, skipped: "CANONICAL_ENTITY_UNAVAILABLE" as const };
  if (budgetCorrelated && subjects.size === 0) throw Error("SOC_MODEL_BUDGET_PROJECTION_BINDING");
  for (const subject of subjects) {
    const identity = hashCanonical({ tenant: event.tenantId, subject, receipt: event.digest });
    const eventId = `${identity.slice(0,8)}-${identity.slice(8,12)}-5${identity.slice(13,16)}-8${identity.slice(17,20)}-${identity.slice(20,32)}`;
    const occurredAt = new Date(event.at).toISOString();
    const summary = { swarmReceipt: event.digest, previousReceipt: event.previousHash, lifecycleEvent: event.kind, journalSequence: event.sequence, externalExecutionOrder: "UNKNOWN", details: event.details };
    const evidenceReferences = [`swarm-receipt:${event.digest}`];
    if (warningCorrelated) evidenceReferences.push(`warning:${event.subjectId}`);
    if (budgetCorrelated) evidenceReferences.push(`soc-alert:${event.subjectId}`);
    await persist("operational_entity_native_replay_events", {
      event_id: eventId, enterprise_id: event.tenantId, operational_entity_id: subject,
      event_type: `SWARM_${event.kind}`, actor_reference: event.actorId, attribution: "CYBER_SENTINELS_INTERPRETATION",
      evidence_references: evidenceReferences, reason_codes: [], payload: summary,
      event_digest: hashCanonical({ eventId, enterpriseId: event.tenantId, entityId: subject, eventType: `SWARM_${event.kind}`, reasonCodes: [], payload: summary, occurredAt }), occurred_at: occurredAt,
    });
    await persist("trust_memory_index", {
      enterprise_id: event.tenantId, subject_id: subject, domain_key: "RUNTIME", memory_type: `SWARM_${event.kind}`,
      source_id: `swarm:${event.digest}:${subject}`, occurred_at: occurredAt, summary,
    });
  }
  return { projected: subjects.size };
}
