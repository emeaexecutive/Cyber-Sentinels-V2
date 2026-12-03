import { InvestigationError, reconstructDecision, simulateHistoricalPolicy, type InvestigationContext } from "./engine.ts";

/** Shared HTTP input boundary. Streaming limits do not trust Content-Length. */
export async function investigationBody(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new InvestigationError("JSON_REQUIRED", 415);
  const reader = request.body?.getReader(); if (!reader) throw new InvestigationError("BODY_REQUIRED", 400);
  const chunks: Uint8Array[] = []; let size = 0;
  try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length;
    if (size > 1_000_000) { await reader.cancel(); throw new InvestigationError("BODY_TOO_LARGE", 413); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>; }
  catch { throw new InvestigationError("INVALID_JSON", 400); }
}
export function investigateRequest(body: Record<string, unknown>, context: InvestigationContext) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !["bundle", "simulation"].includes(k))) throw new InvestigationError("INVALID_REQUEST", 400);
  const report = reconstructDecision(body.bundle, context);
  return { report, simulation: body.simulation === undefined ? null : simulateHistoricalPolicy(body.bundle, body.simulation, context) };
}
export function canonicalHistoryProjection(tenantId: string, transactionId: string, receipt: unknown, replay: unknown) {
  return { version: "replicant-canonical-projection-v1", tenantId, transactionId, status: "INCONCLUSIVE", readOnly: true, executable: false,
    receipt, replay, findings: [{ code: "HISTORICAL_SIGNED_IDENTITY_AUTHORITY_AND_POLICY_BUNDLE_REQUIRED", evidenceRefs: [`receipt:${transactionId}`, `replay:${transactionId}`] }],
    limitation: "Canonical source records are preserved as claims. A receipt signed when read is not proof that every historical identity, authority and policy record was independently signed at decision time." };
}
