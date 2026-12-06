import { createProtectedAuthHandler } from "@/lib/auth/protected-auth";
import { createProtectedAuthClient } from "@/lib/supabase/protected-auth";
export const dynamic = "force-dynamic";
export const POST = createProtectedAuthHandler(async ({ operation, email, password, redirectTo, captchaToken }) => {
  let providerAttemptCount: number | null = null;
  const client = await createProtectedAuthClient({ onResponse: diagnostics => { providerAttemptCount = diagnostics.providerAttemptCount; } });
  const result = await (async () => {
  switch (operation) {
    case "password": return client.auth.signInWithPassword({ email, password, ...(captchaToken ? { options: { captchaToken } } : {}) });
    case "signup": return client.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo, ...(captchaToken ? { captchaToken } : {}) } });
    case "resend": return client.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo, ...(captchaToken ? { captchaToken } : {}) } });
    case "magic-link": return client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo, ...(captchaToken ? { captchaToken } : {}) } });
  }
  })();
  return { ...result, providerAttemptCount };
});
