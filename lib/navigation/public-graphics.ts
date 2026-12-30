// Exact shipped website graphics only. Never treat a file extension or directory
// as authority to expose an otherwise protected route.
export const publicWebsiteGraphics = [
  "/kya-ai-agent-trust-flow.png",
  "/cyber-sentinels-hero.png",
  "/favicon.ico",
  "/favicon.png",
] as const;

export function isPublicWebsiteGraphic(pathname: string, method: string) {
  return (method === "GET" || method === "HEAD") &&
    publicWebsiteGraphics.includes(pathname as (typeof publicWebsiteGraphics)[number]);
}
