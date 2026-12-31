import assert from "node:assert/strict";
import test from "node:test";
import { harness } from "./fixtures/sign-out-session.mjs";
import { clearSignedOutSessionState, revalidateRestoredSession } from "../lib/auth/sign-out.ts";

test("actual logout route closes the current session, clears cookies and denies protected routes; login works again", async () => {
  const h = harness({ fullPlatform: true });
  const login = () => h.client().auth.signInWithPassword({ email: "fixture@example.test", password: "fixture-password" });
  assert.equal((await login()).error, null);
  assert.equal((await h.guard("/dashboard")).status, 200);
  h.jar.set("cyber_admin_verified", "fixture-admin");
  h.jar.set("remember_browser", "fixture-device");
  const response = await h.load("app/api/auth/logout/route.ts").POST(h.request("/api/auth/logout", {}));
  h.apply(response);
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get("location")).pathname, "/login");
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.ok(h.calls.some((call) => call.path.endsWith("/logout") && call.query === "?scope=local"));
  assert.equal((await h.client().auth.getSession()).data.session, null);
  assert.equal(h.jar.has("cyber_admin_verified"), false);
  assert.equal(h.jar.get("remember_browser"), "fixture-device");
  for (const route of ["/dashboard", "/workspace", "/replay", "/trust-centre"]) {
    assert.equal(new URL((await h.guard(route)).headers.get("location")).pathname, "/login");
  }
  assert.equal((await login()).error, null);
  assert.equal((await h.guard("/dashboard")).status, 200);
});

test("account approval blocks protected pages and APIs until the server-side state is approved", async () => {
  const h = harness({ fullPlatform: true });
  await h.client().auth.signInWithPassword({ email: "fixture@example.test", password: "fixture-password" });
  h.setAccessStatus("PENDING");

  const page = await h.guard("/dashboard");
  assert.equal(page.status, 307);
  assert.equal(new URL(page.headers.get("location")).pathname, "/access-pending");
  const api = await h.guard("/api/operational-entities");
  assert.equal(api.status, 403);
  assert.equal((await api.json()).error, "ACCESS_APPROVAL_REQUIRED");
  assert.ok(h.calls.some((call) => call.path.endsWith("/rpc/record_account_access_attempt") && call.body.p_access_granted === false));

  h.setAccessStatus("APPROVED");
  assert.equal((await h.guard("/dashboard")).status, 200);
  assert.equal((await h.guard("/api/operational-entities")).status, 200);
  assert.ok(h.calls.some((call) => call.path.endsWith("/rpc/record_account_access_attempt") && call.body.p_access_granted === true));
});

test("local session cleanup preserves device preferences; Back restore requires server revalidation", () => {
  const state = new Map([["cyber_sentinels_session_started_at", "123"], ["cyber_sentinels_remember_session", "true"]]);
  clearSignedOutSessionState({ removeItem: (key) => state.delete(key) });
  assert.equal(state.has("cyber_sentinels_session_started_at"), false);
  assert.equal(state.get("cyber_sentinels_remember_session"), "true");
  let reloads = 0;
  revalidateRestoredSession({ persisted: false }, () => reloads++);
  revalidateRestoredSession({ persisted: true }, () => reloads++);
  assert.equal(reloads, 1);
});

test("actual website release hard-denies private routes even after synthetic sign-in", async () => {
  const h = harness();
  assert.equal((await h.client().auth.signInWithPassword({ email: "fixture@example.test", password: "fixture-password" })).error, null);
  for (const route of ["/dashboard", "/back-office", "/api/operational-entities", "/api/health"]) {
    const response = await h.guard(route);
    assert.equal(response.status, 503, route);
    assert.equal(response.headers.get("location"), null, route);
    assert.match(response.headers.get("x-robots-tag"), /noindex/, route);
    assert.equal(response.headers.get("cache-control"), "private, no-store", route);
  }
});
