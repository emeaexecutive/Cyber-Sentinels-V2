import { NextResponse } from "next/server";
import { resolveIdentityEnterprise, IdentityApiError } from "@/lib/identity-signals/enterprise-context";
import { checkRequestRateLimit } from "@/lib/security";
import { loadNativeVerification, revokeNativeCredential, NativeVerificationServerError } from "@/lib/operational-entities/native-verification-server";
import { assertSameOrigin, executeOwnerRevocation, readOwnerRevocationBody, type RevocationSnapshot } from "@/lib/operational-entities/owner-revocation-workflow";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { createPublicKey, type KeyObject } from "node:crypto";
import type { ReceiptKeyPolicy } from "@/lib/trust-receipts/key-lifecycle";
import { authorityReceiptSigningKey } from "@/lib/trust-receipts/authority-signature-key";
import { verifyAuthorityReceipt, type AuthorityReceiptSignature } from "@/lib/trust-receipts/authority-signature";

export const dynamic = "force-dynamic";
function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "private, no-store" } });
}
function failure(error: unknown) {
  if (error instanceof Error && error.message === "INPUT_TOO_LARGE") return response({ ok: false, error: "INPUT_TOO_LARGE" }, 413);
  if (error instanceof IdentityApiError || error instanceof NativeVerificationServerError) return response({ ok: false, error: error.code }, error.status);
  return response({ ok: false, error: "RECONCILE_STATE_BEFORE_ANY_FURTHER_ACTION" }, 409);
}
async function reader(request: Request, entityId: string) {
  const context = await resolveIdentityEnterprise(request, ["owner", "admin"]);
  const read = async (id: string): Promise<RevocationSnapshot> => {
    const state = await loadNativeVerification(context, entityId);
    const credential = state.credentials.find((row) => row.credential_id === id);
    if (!credential) throw new NativeVerificationServerError("Credential not found in this entity.", "CREDENTIAL_NOT_FOUND", 404);
    const events = state.replay.filter((row) => row.event_type === "CREDENTIAL_REVOKED" && (row.payload as Record<string, unknown> | null)?.credentialId === id);
    let signatureStatus: RevocationSnapshot["audit"]["signatureStatus"] = "NOT_VERIFIED";
    if (events.length) {
      try {
        const audit = await createServiceRoleClient().from("trust_architecture_audit_log").select("metadata").eq("enterprise_id", context.enterpriseId).eq("target_id", entityId).eq("action", "CREDENTIAL_REVOKED").order("created_at", { ascending: false }).limit(200);
        if (!audit.error) {
          const record = audit.data?.find((row) => events.some((event) => event.event_id === row.metadata?.eventId));
          const receipt = record?.metadata?.revocationReceipt as Record<string, unknown> | undefined;
          const crypto = receipt?.cryptographic_verification as { status?: string; proof?: AuthorityReceiptSignature } | undefined;
          if (crypto?.status === "NOT_CONFIGURED") signatureStatus = "NOT_CONFIGURED";
          if (receipt && crypto?.status === "SIGNED" && crypto.proof) {
            const key: { keyId: string; privateKey: KeyObject; keyPolicy?: ReceiptKeyPolicy } | null = await authorityReceiptSigningKey(context.enterpriseId);
            const { cryptographic_verification: ignored, ...payload } = receipt;
            void ignored;
            if (key && payload.enterprise_id === context.enterpriseId && payload.operational_entity_id === entityId && (payload.payload as Record<string, unknown>)?.credentialId === id && verifyAuthorityReceipt(payload, crypto.proof, { tenantId: context.enterpriseId, receiptId: String(payload.event_id), trustedKeys: new Map([[key.keyId, createPublicKey(key.privateKey)]]), freshKeyPolicy: key.keyPolicy })) signatureStatus = "VERIFIED";
          }
        }
      } catch { /* Missing/unavailable trust material is never labelled verified. */ }
    }
    return { credential: { credential_id: id, state: String(credential.state), revoked_at: credential.revoked_at ? String(credential.revoked_at) : null },
      audit: { eventIds: events.map((row) => String(row.event_id)), digestStatus: events.length ? "RECORDED" : "PENDING", signatureStatus } };
  };
  return { context, read };
}
export async function GET(request: Request, { params }: { params: Promise<{ entityId: string }> }) {
  const limited = checkRequestRateLimit({ route: "/api/operational-entities/owner-revocation:get", req: request, limit: 60, windowMs: 60_000 });
  if (limited) return limited;
  try {
    const entityId = decodeURIComponent((await params).entityId);
    const { read } = await reader(request, entityId);
    const snapshot = await read(new URL(request.url).searchParams.get("credentialId") ?? "");
    return response({ ok: true, snapshot, canonicalReevaluation: "REQUIRES_INDEPENDENT_PERSISTED_EVIDENCE" });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request, { params }: { params: Promise<{ entityId: string }> }) {
  const limited = checkRequestRateLimit({ route: "/api/operational-entities/owner-revocation:post", req: request, limit: 10, windowMs: 60_000 });
  if (limited) return limited;
  try {
    assertSameOrigin(request);
    const entityId = decodeURIComponent((await params).entityId);
    const { context, read } = await reader(request, entityId);
    const result = await executeOwnerRevocation(await readOwnerRevocationBody(request), { read, revoke: (id, reason) => revokeNativeCredential(context, entityId, id, reason) });
    return response({ ok: true, ...result });
  } catch (error) { return failure(error); }
}
