import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getServiceRoleEnv } from "@/lib/env.server";
import { createScopedApplicationClient } from "@/lib/qualification/scoped-application-client";

export function createServiceRoleClient() {
  if (process.env.QUALIFICATION_SCOPED_APPLICATION === "true") {
    // Qualification port has no Auth/admin surface. Normal clients are unchanged.
    return createScopedApplicationClient() as unknown as ReturnType<typeof createClient>;
  }
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_PROJECT_ID === "prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk") {
    throw new Error("SCOPED_APPLICATION_REQUIRED");
  }
  const { supabaseUrl, serviceRoleKey } = getServiceRoleEnv(
    "Supabase service role client"
  );

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
