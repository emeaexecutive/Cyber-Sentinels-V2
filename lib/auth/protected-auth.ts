import { scopedApplicationBinding } from "../qualification/scoped-application-client";
import { getApprovedAuthOrigin, getAuthErrorCode, getAuthErrorStatus, isApprovedSameOriginRequest, validateNewPassword } from "./password-recovery";
import { checkRequestRateLimit, getClientIp, getExpectedTurnstileHostname, getTurnstileTokenFromJson, verifyTurnstileToken } from "../bot-protection";
import { authChallengeActions, type ProtectedAuthOperation } from "./login-experience";
import { readBoundedText } from "../qualification/bounded-body";

export { authChallengeActions } from "./login-experience";
export type { ProtectedAuthOperation } from "./login-experience";

type Input = { operation: ProtectedAuthOperation; email: string; password: string; redirectTo: string; captchaToken?: string };
type Result = { error: { code?: string; message: string; status?: number } | null; data?: { session?: unknown }; providerAttemptCount?: number | null };
const maxAuthRequestBytes = 16 * 1024;

// Production executes after local Siteverify; strictly scoped qualification sends
// the unconsumed token to normal public Supabase Auth for authoritative verification.
export function createProtectedAuthHandler(execute: (input: Input) => Promise<Result>) {
  return async function POST(request: Request) {
    const correlationId = crypto.randomUUID();
    const reply = (body: Record<string, unknown>, status: number) => Response.json({ ...body, correlationId }, { status, headers: { "cache-control": "no-store", "x-correlation-id": correlationId } });
    const origin = getApprovedAuthOrigin(request.url);
    if (!origin || !isApprovedSameOriginRequest(request)) return reply({ error: { message: "Request could not be verified." } }, 403);
    const limited = checkRequestRateLimit(request, "/api/auth/submit", 12, 60_000);
    if (limited) return limited;
    let text: string;
    try {
      text = await readBoundedText(request.body, maxAuthRequestBytes);
    } catch (error) {
      if (error instanceof RangeError && error.message === "BODY_TOO_LARGE") {
        return reply({ error: { message: "Request body is too large." } }, 413);
      }
      return reply({ error: { message: "Invalid authentication request." } }, 400);
    }
    let body: Record<string, unknown> | null;
    try {
      const parsed: unknown = JSON.parse(text);
      body = parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return reply({ error: { message: "Invalid authentication request." } }, 400);
    }
    if (!body) return reply({ error: { message: "Invalid authentication request." } }, 400);
    const operation = body?.operation as ProtectedAuthOperation;
    if (!Object.hasOwn(authChallengeActions, operation)) return reply({ error: { message: "Invalid authentication operation." } }, 400);
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length > 1024 ||
      (operation === "password" && !password) || (operation === "signup" && validateNewPassword(password))) {
      return reply({ error: { message: "Enter valid account details." } }, 400);
    }
    let publicCaptcha = false;
    try { publicCaptcha = Boolean(scopedApplicationBinding(process.env)); }
    catch (error) {
      const reason = error instanceof Error && ["SCOPED_APPLICATION_REQUIRED", "SCOPED_APPLICATION_BINDING_DENIED", "SCOPED_APPLICATION_DATABASE_DENIED"].includes(error.message) ? error.message : "AUTH_CONFIGURATION_UNAVAILABLE";
      console.info("Protected auth request completed.", { correlationId, operation, stage: "configuration", status: 503, reason });
      return reply({ error: { code: "auth_configuration_unavailable", message: "Authentication configuration is unavailable." } }, 503);
    }
    const token = getTurnstileTokenFromJson(body);
    if (publicCaptcha) {
      // Supabase Auth owns verification in the isolated public-key flow. Do not
      // consume this one-use token locally or claim hostname/action verification.
      if (!token || token.length > 2048 || /\s/.test(token)) return reply({ error: { message: "Security check failed. Please complete it again." }, correlationId }, 400);
    } else {
      const check = await verifyTurnstileToken(token, getClientIp(request), getExpectedTurnstileHostname(new URL(request.url).hostname), authChallengeActions[operation]);
      console.info("Protected auth security check completed.", { correlationId, operation, ok: check.ok, reason: check.reason, hostname: check.hostname ?? null, action: check.action ?? null, expectedAction: authChallengeActions[operation], challengeTimestamp: check.challengeTimestamp ?? null });
      if (!check.ok) return reply({ error: { code: check.reason, message: "Security check failed. Please complete it again." }, correlationId }, 400);
    }
    try {
      const result = await execute({ operation, email, password, redirectTo: new URL("/auth/callback", origin).toString(), ...(publicCaptcha ? { captchaToken: token } : {}) });
      const providerCode = result.error ? getAuthErrorCode(result.error) : null;
      const providerStatus = result.error ? getAuthErrorStatus(result.error) : null;
      const providerAttemptCount = Number.isInteger(result.providerAttemptCount) && (result.providerAttemptCount ?? 0) > 0 && (result.providerAttemptCount ?? 0) < 1000 ? result.providerAttemptCount : null;
      const uncertain = providerCode === "request_timeout" || (publicCaptcha && providerCode === "captcha_failed" && (providerAttemptCount ?? 0) > 1);
      const unavailable = uncertain || (providerStatus ?? 0) >= 500;
      const status = result.error ? (unavailable ? 503 : 400) : 200;
      console.info("Protected auth request completed.", { correlationId, operation, stage: publicCaptcha ? "native_captcha_auth" : "auth", status, providerCode, providerStatus, providerAttemptCount });
      if (result.error) return reply({ error: { code: uncertain ? "auth_outcome_unknown" : unavailable ? "auth_service_unavailable" : providerCode, message: "Authentication could not be completed." } }, status);
      return reply({ error: null, data: { session: result.data?.session ?? null } }, 200);
    } catch {
      console.info("Protected auth request completed.", { correlationId, operation, stage: publicCaptcha ? "native_captcha_auth" : "auth", status: 503, reason: "AUTH_TRANSPORT_UNAVAILABLE" });
      return reply({ error: { code: "auth_outcome_unknown", message: "Authentication is temporarily unavailable." } }, 503);
    }
  };
}
