import assert from "node:assert/strict";
import test from "node:test";
import { harness } from "./fixtures/sign-out-session.mjs";
import { clearSignedOutSessionState, revalidateRestoredSession } from "../lib/auth/sign-out.ts";

test("marker-only expired recovery can reach GET logout through middleware and return to normal login", async () => {
  const h = harness();
  h.jar.set("cyber_password_recovery", "expired-fixture-marker");
  h.jar.set("cyber_admin_verified", "expired-fixture-admin");
  const allowed = await h.guard("/api/auth/logout");
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("x-middleware-next"), "1");
  const response = await h.load("app/api/auth/logout/route.ts").GET(new Request("http://localhost:3000/api/auth/logout"));
  h.apply(response);
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get("location")).pathname, "/login");
  assert.equal(h.jar.has("cyber_password_recovery"), false);
  assert.equal(h.jar.has("cyber_admin_verified"), false);
  assert.equal(h.calls.some(call => call.path.endsWith("/token")), false);
  assert.equal(new URL((await h.guard("/dashboard")).headers.get("location")).pathname, "/login");
  assert.equal((await h.guard("/api/operational-entities")).status, 401);
});

test("actual logout route closes the current session, clears cookies and denies protected routes; login works again", async () => {
  const h = harness();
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
  const h = harness();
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
