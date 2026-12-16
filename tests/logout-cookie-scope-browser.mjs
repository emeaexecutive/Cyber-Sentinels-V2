import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "@playwright/test";
import { harness } from "./fixtures/sign-out-session.mjs";

test("supported logout removes host-only and domain-scoped authentication cookies without clearing preferences", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const origin = "https://acceptance.synthetic.test";
    const names = ["cyber_password_recovery", "cyber_admin_verified", "sb-legacy-auth-token.0", "sb-legacy-auth-token.1"];
    for (const name of names) {
      await context.addCookies([
        { url: origin, name, value: "synthetic-host-fixture", secure: true, httpOnly: true, sameSite: "Lax" },
        { domain: ".acceptance.synthetic.test", path: "/", name, value: "synthetic-domain-fixture", secure: true, httpOnly: true, sameSite: "Lax" },
      ]);
    }
    await context.addCookies([{ url: origin, name: "remember_browser", value: "synthetic-preference" }]);
    const h = harness();
    const paths = [];
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname === "/api/auth/logout") {
        paths.push(url.pathname);
        h.jar.clear();
        for (const { name, value } of await context.cookies(origin)) h.jar.set(name, value);
        const response = await h.load("app/api/auth/logout/route.ts").GET(new Request(url));
        assert.equal(response.status, 303);
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.equal(new URL(response.headers.get("location")).pathname, "/login");
        const headers = Object.fromEntries([...response.headers].filter(([key]) => !["set-cookie", "location"].includes(key)));
        headers["set-cookie"] = response.headers.getSetCookie().join("\n");
        // Apply the actual cookie headers without a network redirect: Chromium
        // redirect follow-ups can bypass Playwright interception. No DNS is used.
        return route.fulfill({ status: 200, headers, body: "Synthetic logout complete" });
      }
      return route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Synthetic sign-in fixture</h1>" });
    });
    const page = await context.newPage();
    await page.goto(origin + "/api/auth/logout");
    await page.goto(origin + "/login");
    const remaining = await context.cookies(origin);
    assert.deepEqual(remaining.filter(cookie => names.includes(cookie.name)).map(({ name, domain, path }) => ({ name, domain, path })), []);
    assert.equal(remaining.find(cookie => cookie.name === "remember_browser")?.value, "synthetic-preference");
    assert.equal(paths.length, 1);
    h.jar.clear();
    for (const { name, value } of remaining) h.jar.set(name, value);
    assert.equal((await h.guard("/api/operational-entities")).status, 401);
  } finally {
    await browser.close();
  }
});
