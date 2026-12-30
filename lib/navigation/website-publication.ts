import {isIndexablePublicRoute,protectedRoutePrefixes,routeMatchesPrefix} from "./route-visibility";
export const PUBLIC_WEBSITE_ONLY = true;

// Presentation policy for this isolated website candidate. It never grants
// access: middleware continues to deny private/auth/API operations separately.
const unavailableDestinations = [
  "/login", "/demo", "/demo/hiring-attack", "/design-partner",
  "/enterprise/trust-platform", "/ai-governance", "/transparency",
  "/about/future-of-trust", "/verify/candidate", "/verify/session",
  "/dashboard/governance", "/trust-replay", "/knowledge-base",
  "/developers/api-keys",
];

export const publicDocumentPaths = [
  "/documents/cyber-sentinels-operational-trust-whitepaper-v1.pdf",
  "/documents/cyber-sentinels-public-api.openapi.json",
] as const;

export const additionalPublicPages = ["/trust-principles", "/verification-receipts", "/privacy/cookies"] as const;

export function isExactPublicDocument(pathname: string, method: string) {
  return (method === "GET" || method === "HEAD") && publicDocumentPaths.some(path => pathname === path);
}

export function websiteLinkAvailable(href: string) {
  if (!PUBLIC_WEBSITE_ONLY || !href.startsWith("/") || href.startsWith("//")) return true;
  const parsed = new URL(href, "https://public.invalid");
  const candidate = parsed.pathname === "/es/unavailable"
    ? new URL(parsed.searchParams.get("path") || "/", "https://public.invalid").pathname
    : parsed.pathname.startsWith("/es/") ? parsed.pathname.slice(3) : parsed.pathname;
  if (unavailableDestinations.includes(candidate) || candidate.startsWith("/api/")) return false;
  return isIndexablePublicRoute(candidate) || additionalPublicPages.some(path => path === candidate)
    || !routeMatchesPrefix(candidate,protectedRoutePrefixes);
}
