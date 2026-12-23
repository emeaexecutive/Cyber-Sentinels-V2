import "server-only";
import { singleAttemptAuthFetch, type AuthResponseDiagnostics } from "../auth/protected-auth-transport";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicSupabaseEnv } from "@/lib/env";
import { scopedApplicationBinding } from "../qualification/scoped-application-client";
import { getServiceRoleEnv } from "@/lib/env.server";
import { writeAuthCookieChunks } from "./auth-cookie-chunks";

// Auth only, after application Siteverify. Supabase exempts the server admin
// credential from its own CAPTCHA check, avoiding consuming a token twice.
// Public/anon Auth must independently have CAPTCHA enabled in Supabase.
export async function createProtectedAuthClient(options?: { onResponse: (diagnostics: AuthResponseDiagnostics) => void }) {
  // Invalid scoped configuration throws; it must never fall back to admin Auth.
  const scoped = scopedApplicationBinding(process.env);
  const environment = scoped ? getPublicSupabaseEnv("Scoped public authentication") : getServiceRoleEnv("Protected authentication");
  const supabaseUrl = environment.supabaseUrl;
  const key = "supabaseAnonKey" in environment ? environment.supabaseAnonKey : environment.serviceRoleKey;
  const jar = await cookies();
  return createServerClient(supabaseUrl, key, {
    ...(scoped && options ? { global: { fetch: singleAttemptAuthFetch(options.onResponse) } } : {}),
    cookies: {
      getAll: () => scoped ? jar.getAll() : [],
      setAll: values => writeAuthCookieChunks(jar, values),
    },
  });
}
