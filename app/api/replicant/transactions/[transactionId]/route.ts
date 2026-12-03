import { NextResponse } from "next/server";
import { requireAdminApiAccess } from "@/lib/auth/isAdmin";
import { createClient } from "@/lib/supabase/server";
import { loadCanonicalTrustTransactionHistory } from "@/lib/trust-transaction/server";
import { canonicalHistoryProjection } from "@/lib/replicant/server";
export async function GET(request: Request, { params }: { params: Promise<{ transactionId: string }> }) {
  const client = await createClient(), access = await requireAdminApiAccess(request, client);
  if (!access.ok) return access.response;
  try {
    const { transactionId } = await params, history = await loadCanonicalTrustTransactionHistory({ supabase: client, user: access.user, transactionId });
    return NextResponse.json(canonicalHistoryProjection(history.tenant.id, transactionId, history.receipt, { events: history.events, nativeEnforcement: history.nativeEnforcement }), { headers: { "cache-control": "no-store" } });
  } catch { return NextResponse.json({ error: "INVESTIGATION_NOT_FOUND" }, { status: 404 }); }
}
