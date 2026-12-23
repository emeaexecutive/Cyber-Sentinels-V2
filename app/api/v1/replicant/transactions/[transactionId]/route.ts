import { publicApiResponse, PublicApiError } from "@/lib/public-api/v1/contracts";
import { withPublicApi } from "@/lib/public-api/v1/handler";
import { getExternalReplay, getExternalReceipt } from "@/lib/public-api/v1/runtime";
import { canonicalHistoryProjection } from "@/lib/replicant/server";
export async function GET(request: Request, { params }: { params: Promise<{ transactionId: string }> }) {
  return withPublicApi(request, { route: "/api/v1/replicant/transactions/{transactionId}", routeClass: "read", scopes: ["trust:read"] }, async ({ principal, correlationId, requestId }) => {
    if (!["owner", "admin", "reviewer"].includes(principal.role)) throw new PublicApiError("INSUFFICIENT_SCOPE", "Forensic operator role required.", 403);
    const { transactionId } = await params;
    // Existing public readers enforce both tenant and requesting-client ownership.
    const [receipt, replay] = await Promise.all([getExternalReceipt(principal, transactionId), getExternalReplay(principal, transactionId)]);
    return publicApiResponse(canonicalHistoryProjection(principal.tenantId, transactionId, receipt, replay), {}, correlationId, requestId);
  });
}
