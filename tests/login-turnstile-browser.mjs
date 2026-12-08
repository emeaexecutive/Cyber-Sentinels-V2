import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createServer } from "node:http";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

let browser;
let script;

before(async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React, { useEffect, useState } from "react";
        import { createRoot } from "react-dom/client";
        import LoginPage from "./app/login/page";
        import SpanishLoginPage from "./app/es/login/page";
        import { TurnstileField } from "./components/turnstile-field";
        function WidgetFixture() {
          const [visible, setVisible] = useState(true);
          useEffect(() => { window.__unmountWidget = () => setVisible(false); }, []);
          return visible ? <TurnstileField siteKey="fixture-public-key" action="login"
            onTokenChange={(value) => window.__events.push({ type: "token", value })}
            onErrorChange={(value) => window.__events.push({ type: "error", value })} /> : <p>Widget removed</p>;
        }
        createRoot(document.getElementById("root")).render(
          window.__protected
            ? <main data-protected-fixture><h1>Authenticated fixture workspace</h1></main>
            : location.pathname === "/widget" ? <WidgetFixture /> : window.__spanish ? <SpanishLoginPage /> : <LoginPage />
        );
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY": 'window.__siteKey',
      "process.env.NEXT_PUBLIC_ENABLE_DEV_AUTH": '"false"',
    },
    plugins: [{ name: "turnstile-fixture-boundaries", setup(builder) {
      builder.onResolve({ filter: /^next\/(link|navigation)$/ }, ({ path }) => ({ path, namespace: "fixture" }));
      builder.onResolve({ filter: /^@\/lib\/supabase\/client$/ }, () => ({ path: "auth-client", namespace: "fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
        resolveDir: process.cwd(),
        contents: path === "next/link"
          ? 'import React from "react"; export default function Link(props) { return React.createElement("a", props); }'
          : path === "next/navigation"
            ? 'const router = { push: () => { throw new Error("Unexpected navigation"); } }; export const useRouter = () => router;'
            : `export const createClient = () => ({ auth: {
                getUser: async () => ({ data: { user: null }, error: null }),
                setSession: async () => ({ error: null }),
              } });`,
      }));
    } }],
  });
  script = bundle.outputFiles[0].text;
  browser = await chromium.launch({ headless: true });
});

after(async () => { await browser?.close(); });

// Only external boundaries are simulated. The actual LoginPage and TurnstileField
// are bundled above; no real challenge, account, token, or provider is contacted.
const providerScript = `
  window.__installTurnstile = () => {
    window.turnstile = {
      render: (_container, options) => {
        window.__widgets.push(options);
        return "fixture-widget-" + window.__widgets.length;
      },
      reset: (id) => { window.__resets.push(id); },
      remove: (id) => { window.__removes.push(id); },
    };
  };
  if (!window.__delayApi) window.__installTurnstile();
`;

async function withFixture(options, run) {
  const errors = [];
  const requests = [];
  const documents = [];
  const authenticationRequests = [];
  const protectedRequests = [];
  const sequence = [];
  let verification = { status: 400, body: { ok: false, code: "INVALID_TOKEN" } };
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.url === "/fixture.js") {
      res.setHeader("Content-Type", "application/javascript");
      return res.end(script);
    }
    if (req.url === "/favicon.ico") { res.statusCode = 204; return res.end(); }
    if (req.url === "/__fixture/sign-in" || req.url === "/api/auth/replay-event") {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        if (req.url === "/__fixture/sign-in") {
          authenticationRequests.push(JSON.parse(body));
          sequence.push("mock-authentication");
          res.setHeader("Set-Cookie", "fixture_authenticated=1; Path=/; HttpOnly; SameSite=Lax");
        } else {
          sequence.push(`replay:${JSON.parse(body).event_type}`);
        }
        res.setHeader("Content-Type", "application/json");
        res.end('{"ok":true}');
      });
      return;
    }
    documents.push(req.url);
    const protectedPage = req.url === "/operational-entities";
    const authenticated = Boolean(req.headers.cookie?.includes("fixture_authenticated=1"));
    if (protectedPage) {
      sequence.push("protected-document");
      protectedRequests.push({ authenticated, destination: req.headers["sec-fetch-dest"] });
    }
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script>
      window.__siteKey=${JSON.stringify(options.missingSiteKey ? "" : options.siteKey ?? "fixture-public-key")};window.__spanish=${Boolean(options.spanish)};
      window.__delayApi=${Boolean(options.delayApi)};
      window.__authSuccess=${Boolean(options.authSuccess)};window.__protected=${protectedPage && authenticated};
      window.__widgets=[];window.__resets=[];window.__removes=[];window.__events=[];window.__authCalls=0;
      </script><script src="/fixture.js"></script></body></html>`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ viewport: options.viewport ?? { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.href === "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit") {
      return route.fulfill({ contentType: "application/javascript", body: providerScript });
    }
    if (url.origin === origin && ["/api/auth/submit", "/api/auth/password-reset/request"].includes(url.pathname)) {
      const input = route.request().postDataJSON();
      requests.push(input);
      if (url.pathname === "/api/auth/submit") assert.equal(input.operation, options.operation ?? "password");
      sequence.push("mock-verification");
      if (options.authDelayMs) await new Promise(resolve => setTimeout(resolve, options.authDelayMs));
      if (verification.transportFailure) return route.abort("failed");
      if (url.pathname === "/api/auth/submit" && verification.status === 200) {
        await page.evaluate(() => window.__authCalls++);
        authenticationRequests.push({ email: input.email, password: input.password });
        sequence.push("mock-authentication");
        if (options.authSuccess) {
          await context.addCookies([{name:"fixture_authenticated", value:"1", url:origin, httpOnly:true, sameSite:"Lax"}]);
          return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({error:null,data:{session:{access_token:"fixture-access",refresh_token:"fixture-refresh"}}})});
        }
        return route.fulfill({status:400,contentType:"application/json",body:JSON.stringify({error:{code:"invalid_credentials",message:"Invalid credentials"}})});
      }
      return route.fulfill({ status: verification.status, contentType: "application/json", body: JSON.stringify(verification.body) });
    }
    if (url.origin === origin) return route.continue();
    errors.push(`Unexpected external request: ${url.origin}`);
    return route.abort();
  });
  try {
    if (options.clock) await page.clock.install();
    await page.goto(`${origin}${options.path ?? "/login"}`);
    if (options.missingSiteKey) {
      await page.getByRole("alert").waitFor();
    } else if (options.delayApi) {
      await page.locator('[data-turnstile-script-loaded="true"]').waitFor({ state: "attached" });
    } else {
      await page.waitForFunction(() => window.__widgets.length === 1);
      await settle(page);
    }
    await run({ page, requests, authenticationRequests, protectedRequests, sequence, setVerification: (value) => { verification = value; } });
    assert.deepEqual(documents, options.expectedDocuments ?? [options.path ?? "/login"], "only the expected full documents may be requested");
    assert.equal(context.pages().length, 1, "authentication must not open another tab");
    assert.deepEqual(errors, []);
  } finally {
    await context.unrouteAll({ behavior: "wait" });
    await context.close();
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  }
}

async function settle(page) {
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
}

async function issueToken(page, token = "fixture-fresh-token") {
  await page.evaluate((value) => window.__widgets.at(-1).callback(value), token);
  await settle(page);
}

async function fillLogin(page) {
  await page.getByLabel("Email", { exact: true }).fill("fixture@example.test");
  await page.getByPlaceholder("Password", { exact: true }).fill("fixture-password");
}

for (const width of [1440, 390]) {
  test(`real login completes password sign-in with mocked Turnstile/authentication at ${width}px`, async () => {
    await withFixture({
      authSuccess: true, viewport: { width, height: 844 }, expectedDocuments: ["/login", "/operational-entities"],
    }, async ({ page, requests, authenticationRequests, protectedRequests, sequence, setVerification }) => {
      setVerification({ status: 200, body: { ok: true } });
      await fillLogin(page);
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
      await expect(page.locator("[data-protected-fixture]")).toHaveCount(0);
      assert.deepEqual(authenticationRequests, []);
      await issueToken(page, "fixture-success-token");
      await page.evaluate(() => { window.__loginDocumentMarker = true; });
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Authenticated fixture workspace", exact: true })).toBeVisible();
      assert.equal(new URL(page.url()).pathname, "/operational-entities");
      assert.equal(await page.evaluate(() => window.__loginDocumentMarker), undefined, "authentication must load a new document");
      assert.equal(await page.evaluate(() => window.innerWidth), width);
      assert.deepEqual(requests, [{ operation: "password", email: "fixture@example.test", password: "fixture-password", turnstileToken: "fixture-success-token" }]);
      assert.deepEqual(authenticationRequests, [{ email: "fixture@example.test", password: "fixture-password" }]);
      assert.deepEqual(protectedRequests, [{ authenticated: true, destination: "document" }]);
      assert.deepEqual(sequence, ["mock-verification", "mock-authentication", "replay:login", "protected-document"]);
    });
  });
}

test("a fresh challenge clears the previous security banner and enables login", async () => {
  await withFixture({}, async ({ page, requests }) => {
    const signIn = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(signIn).toBeDisabled();
    await page.evaluate(() => window.__widgets[0]["error-callback"]("200500"));
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(signIn).toBeDisabled();
    await issueToken(page);
    await expect(signIn).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    assert.deepEqual(requests, []);
    assert.equal(await page.evaluate(() => window.__authCalls), 0);
  });
});

test("login displays controlled actionable messages for mapped widget failures", async () => {
  await withFixture({}, async ({ page, requests }) => {
    for (const [code, message] of [
      ["110100", "The security check's public site key is invalid. Cloudflare 110100. Please contact support."],
      ["110110", "The security check's public site key was not found. Cloudflare 110110. Please contact support."],
      ["400020", "The security check's public site key is invalid. Cloudflare 400020. Please contact support."],
      ["400070", "The security check's public site key is disabled. Cloudflare 400070. Please contact support."],
      ["110200", "The security check is not authorised for this site. Please contact support."],
      ["200500", "The security check could not connect. Check blockers or your network, then reload."],
      ["untrusted-provider-detail", "Security check failed. Please refresh the page and try again."],
    ]) {
      await page.evaluate((value) => window.__widgets[0]["error-callback"](value), code);
      await expect(page.getByRole("alert")).toHaveText(message);
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
      assert.deepEqual(requests, [], "widget initialization failure must not submit authentication");
      assert.equal(await page.evaluate(() => window.__authCalls), 0);
    }
  });
});

test("login forwards exact public site-key bytes and initialization options without character repair or whitespace rewriting", async () => {
  for (const siteKey of ["0x4SYNTHETICIlO0publicKey", " 0x4SYNTHETICIlO0publicKey\r\n"]) {
    await withFixture({ siteKey }, async ({ page, requests }) => {
      const observed = await page.evaluate(() => {
        const options = window.__widgets[0];
        return { sitekey: options.sitekey, bytes: Array.from(new TextEncoder().encode(options.sitekey)),
          action: options.action, appearance: options.appearance, responseField: options["response-field"],
          script: document.querySelector('script[src*="challenges.cloudflare.com"]').src };
      });
      assert.equal(observed.sitekey, siteKey);
      assert.deepEqual(observed.bytes, Array.from(Buffer.from(siteKey, "utf8")));
      assert.equal(observed.action, "login");
      assert.equal(observed.appearance, "interaction-only");
      assert.equal(observed.responseField, false);
      assert.equal(observed.script, "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
      assert.deepEqual(requests, []);
    });
  }
});

test("verification transport failure discards the submitted token until a fresh challenge succeeds", async () => {
  await withFixture({}, async ({ page, requests, setVerification }) => {
    setVerification({ transportFailure: true });
    await fillLogin(page);
    await issueToken(page, "fixture-possibly-consumed-token");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
    assert.deepEqual(await page.evaluate(() => window.__resets), ["fixture-widget-1"]);
    assert.equal(await page.locator('input[name="cf-turnstile-response"]').inputValue(), "");
    assert.deepEqual(requests, [{ operation: "password", email: "fixture@example.test", password: "fixture-password", turnstileToken: "fixture-possibly-consumed-token" }]);
    assert.equal(await page.evaluate(() => window.__authCalls), 0);
    setVerification({ status: 200, body: { ok: true } });
    await issueToken(page, "fixture-replacement-token");
    await expect(page.getByRole("alert")).toContainText("Check your email if you requested a message");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");
    assert.deepEqual(requests.map(({ turnstileToken }) => turnstileToken), ["fixture-possibly-consumed-token", "fixture-replacement-token"]);
    assert.equal(await page.evaluate(() => window.__authCalls), 1);
  });
});

test("reset's empty callback preserves verification failure until a fresh token arrives", async () => {
  await withFixture({}, async ({ page }) => {
    await fillLogin(page);
    await issueToken(page);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForFunction(() => window.__resets.length === 1);
    await settle(page);
    await expect(page.getByRole("alert")).toHaveText("We couldn't complete the security check. Please try again.");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
    assert.equal(await page.evaluate(() => window.__authCalls), 0);
    await issueToken(page, "fixture-next-token");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

test("reset-email transport failure also discards its potentially consumed challenge", async () => {
  await withFixture({ path: "/login?mode=forgot-password" }, async ({ page, requests, setVerification }) => {
    setVerification({ transportFailure: true });
    await page.getByLabel("Email", { exact: true }).fill("fixture@example.test");
    await issueToken(page, "fixture-reset-email-token");
    await page.getByRole("button", { name: "Send reset link", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("We couldn't send the reset email. Please try again.");
    await expect(page.getByRole("button", { name: "Send reset link", exact: true })).toBeDisabled();
    assert.deepEqual(await page.evaluate(() => window.__resets), ["fixture-widget-1"]);
    assert.equal(await page.locator('input[name="cf-turnstile-response"]').inputValue(), "");
    assert.deepEqual(requests, [{ email: "fixture@example.test", turnstileToken: "fixture-reset-email-token" }]);
    assert.equal(await page.evaluate(() => window.__authCalls), 0);
    await issueToken(page, "fixture-reset-email-replacement");
    await expect(page.getByRole("button", { name: "Send reset link", exact: true })).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveText("We couldn't send the reset email. Please try again.");
  });
});

for (const scenario of [
  { label: "authentication error", status: 200, body: { ok: true }, message: "Email or password is incorrect.", authCalls: 1 },
  { label: "rate limit", status: 429, body: { ok: false }, message: "Too many attempts. Please wait a moment and try again.", authCalls: 0 },
]) {
  test(`fresh tokens preserve an unrelated ${scenario.label}`, async () => {
    await withFixture({}, async ({ page, setVerification }) => {
      setVerification(scenario);
      await fillLogin(page);
      await issueToken(page);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("alert")).toHaveText(scenario.message);
      await issueToken(page, "fixture-following-token");
      await expect(page.getByRole("alert")).toHaveText(scenario.message);
      assert.equal(await page.evaluate(() => window.__authCalls), scenario.authCalls);
    });
  });
}

test("unmount cancels delayed API polling without a late parent error", async () => {
  await withFixture({ path: "/widget", delayApi: true, clock: true }, async ({ page }) => {
    await page.evaluate(() => window.__unmountWidget());
    await expect(page.getByText("Widget removed", { exact: true })).toBeVisible();
    await page.evaluate(() => { window.__events = []; });
    await page.clock.runFor(10_100);
    assert.deepEqual(await page.evaluate(() => window.__events), []);
    assert.deepEqual(await page.evaluate(() => window.__widgets), []);
  });
});

test("callbacks retained by a removed widget cannot publish tokens or errors", async () => {
  await withFixture({ path: "/widget" }, async ({ page }) => {
    await page.evaluate(() => window.__unmountWidget());
    await expect(page.getByText("Widget removed", { exact: true })).toBeVisible();
    await page.evaluate(() => {
      window.__events = [];
      const old = window.__widgets[0];
      old.callback("fixture-late-token");
      old["error-callback"]("110200");
      old["expired-callback"]();
      old["timeout-callback"]();
    });
    await settle(page);
    assert.deepEqual(await page.evaluate(() => window.__events), []);
    assert.deepEqual(await page.evaluate(() => window.__removes), ["fixture-widget-1"]);
  });
});

for (const spanish of [false, true]) {
  test(`CAPTCHA rejection stays a localized security failure (${spanish ? 'es' : 'en'})`, async () => {
    await withFixture({ spanish }, async ({ page, requests, setVerification }) => {
      setVerification({ status: 400, body: { error: { code: 'captcha_failed', message: 'untrusted provider detail' } } });
      await page.getByLabel(spanish ? 'Correo electr\u00f3nico' : 'Email', { exact: true }).fill('fixture@example.test');
      await page.getByPlaceholder(spanish ? 'Contrase\u00f1a' : 'Password', { exact: true }).fill('fixture-password');
      await issueToken(page);
      await page.getByRole('button', { name: spanish ? 'Iniciar sesi\u00f3n' : 'Sign in', exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(spanish ? 'No se pudo completar la comprobaci\u00f3n de seguridad. Int\u00e9ntalo de nuevo.' : "We couldn't complete the security check. Please try again.");
      assert.equal(requests.length, 1);
      await expect(page.getByRole('button', { name: spanish ? 'Iniciar sesi\u00f3n' : 'Sign in', exact: true })).toBeDisabled();
      await issueToken(page, 'replacement-token');
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  });
  test(`required missing CAPTCHA key disables submission (${spanish ? 'es' : 'en'})`, async () => {
    await withFixture({ missingSiteKey: true, spanish }, async ({ page, requests }) => {
      await expect(page.getByRole('button', { name: spanish ? 'Iniciar sesi\u00f3n' : 'Sign in', exact: true })).toBeDisabled();
      assert.equal(await page.locator('.cf-turnstile').count(), 0);
      assert.deepEqual(requests, []);
    });
  });
}

// The production incident returned after ~11s; the old 8s race hid that result.
test("protected auth remains pending beyond eight seconds and submits its CAPTCHA only once", async () => {
  await withFixture({ authDelayMs: 9500 }, async ({ page, requests, setVerification }) => {
    setVerification({ status: 200, body: { ok: true } });
    await fillLogin(page);
    await issueToken(page);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await new Promise(resolve => setTimeout(resolve, 8500));
    await expect(page.getByRole("button", { name: "Signing in...", exact: true })).toBeDisabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("alert")).toContainText("Email or password is incorrect.");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].turnstileToken, "fixture-fresh-token");
  });
});

for (const spanish of [false, true]) {
 test(`uncertain signup response stays safe and requires a fresh challenge (${spanish ? 'es' : 'en'})`, async () => {
  await withFixture({ spanish, operation: "signup" }, async ({page,requests,setVerification}) => {
   await page.getByRole('button',{name:spanish?'Crear cuenta':'Create account',exact:true}).click();
   setVerification({status:503,body:{error:{code:'auth_outcome_unknown',message:'private SMTP failure'}}});
   await page.getByLabel(spanish?'Correo electr\u00f3nico de trabajo':'Work email',{exact:true}).fill('fixture@example.test');
   await page.getByPlaceholder(spanish?'Contrase\u00f1a':'Password',{exact:true}).fill('Fixture-Password-123!');
   await page.getByPlaceholder(spanish?'Confirmar contrase\u00f1a':'Confirm password',{exact:true}).fill('Fixture-Password-123!');
   await issueToken(page);
   await page.getByRole('button',{name:spanish?'Crear cuenta':'Create account',exact:true}).click();
   await expect(page.getByRole('alert')).toContainText(spanish?'Revisa tu correo':'Check your email');
   await expect(page.getByRole('alert')).not.toContainText('SMTP');
   await expect(page.getByRole('button',{name:spanish?'Crear cuenta':'Create account',exact:true})).toBeDisabled();
   assert.equal(requests.length,1);
   await issueToken(page,'new-challenge');
   await expect(page.getByRole('alert')).toContainText(spanish?'Revisa tu correo':'Check your email');
   assert.equal(requests.length,1);
  });
 });
}

test('protected request aborts at its bound without replaying the submitted token',async()=>{
 await withFixture({authDelayMs:21000},async({page,requests,setVerification})=>{
  setVerification({status:200,body:{ok:true}});
  await fillLogin(page);await issueToken(page);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Check your email if you requested a message',{timeout:23000});
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeDisabled();
  assert.equal(requests.length,1);
  assert.equal(await page.locator('input[name="cf-turnstile-response"]').inputValue(),'');
 });
});
