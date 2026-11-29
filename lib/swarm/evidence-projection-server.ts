import "server-only";
import { createServiceRoleClient } from "../supabase/service-role";
import type { SwarmEvent } from "./containment";
import { projectSwarmReceipt, budgetProjectionEntity } from "./evidence-projection";
export async function persistSwarmReceiptProjection(receipt: SwarmEvent, recoveredBudgetEntity?: string) {
  const db = createServiceRoleClient();
  const outcome = await projectSwarmReceipt(receipt, async (table, row) => {
    const result = await db.from(table).insert(row);
    if (result.error && result.error.code !== "23505") throw new Error("SWARM_PROJECTION_UNAVAILABLE");
  }, recoveredBudgetEntity);
  if ("skipped" in outcome) console.warn("Swarm receipt projection skipped.", { kind: receipt.kind, sequence: receipt.sequence, reason: outcome.skipped });
}

/** Invoked automatically by controlled execution and authenticated operations. */
export async function recoverPersistedSwarmProjections(tenantId: string) {
  const db = createServiceRoleClient();
  const { swarmRpcPersistence } = await import("./rpc-persistence");
  const { recoverCurrentSwarmProjections } = await import("./projection-recovery");
  async function cursor(expected: number | null = null, next: number | null = null) {
    const result = await db.rpc("swarm_projection_cursor_v1", { p_tenant_id: tenantId, p_expected: expected, p_next: next });
    if (result.error || !Number.isSafeInteger(result.data)) throw new Error("SWARM_PROJECTION_CURSOR_UNAVAILABLE");
    return result.data as number;
  }
  let journal: SwarmEvent[] = [];
  return recoverCurrentSwarmProjections(tenantId, async () => {
    const state = await swarmRpcPersistence((name, args) => db.rpc(name, args)).load(tenantId);
    journal = state?.state.events ?? [];
    return state?.state.events ?? null;
  }, { read: () => cursor(), advance: cursor }, event => persistSwarmReceiptProjection(event, budgetProjectionEntity(event, journal)));
}
