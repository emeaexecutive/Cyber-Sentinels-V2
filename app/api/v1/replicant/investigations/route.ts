import { publicApiResponse, PublicApiError } from "@/lib/public-api/v1/contracts";
import { withPublicApi } from "@/lib/public-api/v1/handler";
import { InvestigationError } from "@/lib/replicant/engine";
import { investigationBody, investigationContext, investigateRequest } from "@/lib/replicant/server";

export async function POST(request: Request) {
  return withPublicApi(request, { route: "/api/v1/replicant/investigations", routeClass: "read", scopes: ["trust:read"] }, async ({ principal, correlationId, requestId }) => {
    try {
      const result = investigateRequest(await investigationBody(request), investigationContext(principal.tenantId, principal.clientId, ["owner", "admin", "reviewer"].includes(principal.role)));
      return publicApiResponse(result, {}, correlationId, requestId);
    } catch (e) { if (e instanceof InvestigationError) throw new PublicApiError("INVALID_REQUEST", e.code, e.status); throw e; }
  });
}
