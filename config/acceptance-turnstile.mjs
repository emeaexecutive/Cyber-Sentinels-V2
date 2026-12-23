// Public value copied directly from the existing Acceptance widget, 5 Dec 2026.
// This contract contains no private secret and applies only to Acceptance Preview.
export const acceptanceTurnstileSiteKey = "0x4AAAAAAGYNlC3a030g6gSc";

export function assertAcceptanceTurnstilePublicKey(env = process.env) {
  if (env.VERCEL_ENV !== "preview" || env.VERCEL_PROJECT_ID !== "prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk") return;
  if (env.NEXT_PUBLIC_TURNSTILE_SITE_KEY !== acceptanceTurnstileSiteKey) {
    throw new Error("ACCEPTANCE_TURNSTILE_PUBLIC_KEY_MISMATCH");
  }
}
