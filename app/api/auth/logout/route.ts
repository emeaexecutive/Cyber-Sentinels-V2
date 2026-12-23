import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { serializeCookieHeader } from "@supabase/ssr";
import {
  adminVerifiedCookieName,
  getAdminCookieOptions,
} from "@/lib/admin-auth";
import {
  createClient,
  isInvalidRefreshTokenError,
} from "@/lib/supabase/server";
import { recordAuthReplayEvent } from "@/lib/auth/auth-replay-events";
import {
  PASSWORD_RECOVERY_COOKIE,
  passwordRecoveryCookieOptions,
} from "@/lib/auth/password-recovery";

async function logout(req: Request) {
  const authHeaders = new Headers();
  const cookieStore = await cookies();
  const authCookieNames = new Set(cookieStore.getAll().map(cookie => cookie.name).filter(name => name.startsWith("sb-")));
  authCookieNames.add(adminVerifiedCookieName);
  authCookieNames.add(PASSWORD_RECOVERY_COOKIE);
  const supabase = await createClient(authHeaders, {
    // Logout owns all expiry headers. Framework cookie merging keys by name and
    // would otherwise collapse distinct host-only/domain deletion headers.
    onCookieWrite: writes => writes.forEach(({ name }) => {
      if (name.startsWith("sb-")) authCookieNames.add(name);
    }),
    redirectOnInvalidRefresh: false,
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    await recordAuthReplayEvent(supabase, {
      user,
      eventType: "logout",
      request: req,
      decision: "allow",
      trustPosture: "session_closed",
    });
  }

  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error && !isInvalidRefreshTokenError(error)) {
      throw error;
    }
  } catch (error) {
    if (!isInvalidRefreshTokenError(error)) {
      throw error;
    }
  }

  const response = NextResponse.redirect(new URL("/login", req.url), {
    status: 303,
  });
  response.headers.set(
    "Cache-Control",
    authHeaders.get("Cache-Control") ??
      "private, no-cache, no-store, must-revalidate, max-age=0"
  );
  response.headers.set("Expires", authHeaders.get("Expires") ?? "0");
  response.headers.set("Pragma", authHeaders.get("Pragma") ?? "no-cache");
  const optionsFor = (name: string) => name === PASSWORD_RECOVERY_COOKIE
    ? passwordRecoveryCookieOptions(0)
    : name === adminVerifiedCookieName ? { ...getAdminCookieOptions(), maxAge: 0 } : { path: "/", maxAge: 0 };
  for (const name of authCookieNames) response.cookies.set(name, "", optionsFor(name));
  const hostname = new URL(req.url).hostname;
  if (hostname.includes(".") && !/^[0-9.]+$/.test(hostname)) {
    // Chromium distinguishes host-only and Domain cookies even at the same host.
    // Append after cookies.set so both scoped expiry headers survive unchanged.
    for (const name of authCookieNames) response.headers.append("Set-Cookie", serializeCookieHeader(name, "", {
      ...optionsFor(name), domain: hostname,
    }));
  }

  return response;
}

export async function GET(req: Request) {
  return logout(req);
}

export async function POST(req: Request) {
  return logout(req);
}
