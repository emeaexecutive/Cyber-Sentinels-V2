import { NextResponse } from "next/server";
import { requireAdminApiAccess } from "@/lib/auth/isAdmin";
import { createClient } from "@/lib/supabase/server";
import { resolveSessionTenant } from "@/lib/trust-transaction/server";
import { InvestigationError } from "@/lib/replicant/engine";
import { investigationBody, investigationContext, investigateRequest } from "@/lib/replicant/server";
export async function POST(request: Request) {
  const client = await createClient(), access = await requireAdminApiAccess(request, client);
  if (!access.ok) return access.response;
  try {
    const tenant = await resolveSessionTenant(client, access.user);
    return NextResponse.json(investigateRequest(await investigationBody(request), investigationContext(tenant.id, access.user.id, true)), { headers: { "cache-control": "no-store" } });
  } catch (e) { return NextResponse.json({ error: e instanceof InvestigationError ? e.code : "INVESTIGATION_UNAVAILABLE" }, { status: e instanceof InvestigationError ? e.status : 503 }); }
}
