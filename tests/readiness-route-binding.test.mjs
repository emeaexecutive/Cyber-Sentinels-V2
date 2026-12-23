import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { configuredProjectBinding, verifyRuntimeProjectBinding } from "../lib/readiness/project-binding.ts";
import { publicApiEnvironmentMetadata } from "../lib/public-api/v1/environment.ts";
import { apiKeyPepperConfigured } from "../lib/public-api/v1/api-key-crypto.ts";
import { scopedApplicationBinding, createScopedApplicationPort } from "../lib/qualification/scoped-application-client.ts";
const require = createRequire(import.meta.url);
const source = ts.transpileModule(readFileSync("app/api/ready/route.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const staging = "agpyhygpfmppjkxwcpac";
const key = role => `e30.${Buffer.from(JSON.stringify({ ref: staging, role })).toString("base64url")}.fixture`;

test("actual readiness projections reach the strict scoped database contract", async () => {
  const previous = { ...process.env };
  const calls = [];
  const logs = [];
  Object.assign(process.env, { VERCEL_ENV: "test", API_KEY_ROTATION_SECRET: "synthetic-test-only-rotation-value-32" });
  delete process.env.QUALIFICATION_SCOPED_APPLICATION;
  const db = createScopedApplicationPort(async command => {
    calls.push(command);
    return { data: command.rpc ? { ready: true } : [], error: null };
  });
  const loadedModule = { exports: {} };
  const mocks = {
    "@/lib/env": { getMissingEnv: () => [] },
    "@/lib/qualification/scoped-application-client": { scopedApplicationBinding: () => null },
    "@/lib/public-api/v1/environment": { publicApiEnvironmentMetadata: () => ({ valid: true }) },
    "@/lib/public-api/v1/api-key-crypto": { apiKeyPepperConfigured: () => true },
    "@/lib/readiness/project-binding": { verifyRuntimeProjectBinding: async () => ({ valid: true }) },
    "@/lib/readiness/enterprise-trust-registry": {
      evaluateEnterpriseTrustRegistry: () => ({ state: "READY" }),
      buildEnterpriseTrustReadinessResponse: () => ({ statusCode: 200, body: { status: "READY", checks: {} } }),
    },
    "@/lib/supabase/service-role": { createServiceRoleClient: () => db },
  };
  try {
    new Function("require", "module", "exports", "console", source)(id => mocks[id] ?? require(id), loadedModule, loadedModule.exports, { error: (...args) => logs.push(args) });
    const response = await loadedModule.exports.GET();
    assert.equal(response.status, 200);
    assert.deepEqual(calls.map(c => c.relation ?? c.rpc), ["public_api_readiness_v1", "trust_domain_versions", "api_keys"]);
    assert.equal(calls.find(c => c.relation === "trust_domain_versions").columns, "domain_key,version,active");
    assert.deepEqual(logs, []);
    assert.throws(() => db.from("trust_domain_versions").select("domain_key;drop table api_keys"), /SCOPED_COLUMNS_DENIED/);
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in previous)) delete process.env[name];
    Object.assign(process.env, previous);
  }
});

test("readiness logs only bounded stage and error classification when client creation fails", async () => {
  const previous = { ...process.env };
  const logs = [];
  let simulatedCode = "ECONNREFUSED";
  Object.assign(process.env, { VERCEL_ENV: "test", API_KEY_ROTATION_SECRET: "synthetic-test-only-rotation-value-32" });
  delete process.env.QUALIFICATION_SCOPED_APPLICATION;
  const loadedModule = { exports: {} };
  const mocks = {
    "@/lib/env": { getMissingEnv: () => [] },
    "@/lib/qualification/scoped-application-client": { scopedApplicationBinding: () => null },
    "@/lib/public-api/v1/environment": { publicApiEnvironmentMetadata: () => ({ valid: true }) },
    "@/lib/public-api/v1/api-key-crypto": { apiKeyPepperConfigured: () => true },
    "@/lib/readiness/project-binding": { verifyRuntimeProjectBinding: async () => ({ valid: true }) },
    "@/lib/readiness/enterprise-trust-registry": {},
    "@/lib/supabase/service-role": { createServiceRoleClient() {
      throw Object.assign(new TypeError("synthetic credential-shaped detail must never appear in diagnostics"), { code: simulatedCode });
    } },
  };
  try {
    new Function("require", "module", "exports", "console", source)(id => mocks[id] ?? require(id), loadedModule, loadedModule.exports, { error: (...args) => logs.push(args) });
    const response = await loadedModule.exports.GET();
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.reasonCode, "DATA_PLANE_UNAVAILABLE");
    assert.deepEqual(logs, [["Readiness data-plane probe failed.", { stage: "database_client", code: "ECONNREFUSED", name: "TypeError" }]]);
    assert.equal(JSON.stringify({ body, logs }).includes("credential-shaped"), false);
    simulatedCode = "SYNTHETIC_SENSITIVE_VALUE_NOT_AN_ERROR_CODE";
    assert.equal((await loadedModule.exports.GET()).status, 503);
    assert.deepEqual(logs[1], ["Readiness data-plane probe failed.", { stage: "database_client", code: "UNEXPECTED_ERROR", name: "TypeError" }]);
    assert.equal(JSON.stringify(logs).includes(simulatedCode), false);
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in previous)) delete process.env[name];
    Object.assign(process.env, previous);
  }
});

test("actual readiness route rejects a Production data plane before creating a database client", async () => {
  const previous = { ...process.env };
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  let databaseClients = 0;
  Object.assign(process.env, {
    CYBER_SENTINELS_ENVIRONMENT: "staging", CYBER_SENTINELS_PUBLIC_ORIGIN: "https://staging.cybersentinels.com",
    NEXT_PUBLIC_SUPABASE_URL: "https://kecgtsfibkypjuaxqbjx.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: key("anon"), SUPABASE_SERVICE_ROLE_KEY: key("service_role"),
    API_KEY_PEPPER: "fixture-stable-pepper-at-least-32-characters",
      ["API_KEY_ROTATION_SECRET"]: "synthetic-test-only-rotation-value-32",
  });
  delete process.env.SUPABASE_URL;
  globalThis.fetch = async () => { networkCalls++; return new Response(null, { status: 200 }); };
  const loadedModule = { exports: {} };
  const load = id => {
    if (id === "@/lib/env") return { getMissingEnv: names => names.filter(name => !process.env[name]?.trim()) };
    if (id === "@/lib/qualification/scoped-application-client") return { scopedApplicationBinding };
    if (id === "@/lib/public-api/v1/environment") return { publicApiEnvironmentMetadata };
    if (id === "@/lib/public-api/v1/api-key-crypto") return { apiKeyPepperConfigured };
    if (id === "@/lib/readiness/project-binding") return { configuredProjectBinding, verifyRuntimeProjectBinding };
    if (id === "@/lib/supabase/service-role") return { createServiceRoleClient() { databaseClients++; throw new Error("must not connect"); } };
    if (id === "@/lib/readiness/enterprise-trust-registry") return {};
    return require(id);
  };
  try {
    new Function("require", "module", "exports", source)(load, loadedModule, loadedModule.exports);
    const response = await loadedModule.exports.GET();
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.reasonCode, "PROJECT_BINDING_INVALID");
    assert.equal(body.projectBinding.statuses.NEXT_PUBLIC_SUPABASE_URL, "WRONG ENVIRONMENT");
    assert.equal(networkCalls, 0);
    assert.equal(databaseClients, 0);
    assert.equal(JSON.stringify(body).includes(process.env.SUPABASE_SERVICE_ROLE_KEY), false);
    process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${staging}.supabase.co`;
    delete process.env.API_KEY_PEPPER;
    delete process.env.PUBLIC_API_KEY_PEPPER;
    const missingPepper = await loadedModule.exports.GET();
    assert.equal(missingPepper.status, 503);
    assert.equal((await missingPepper.json()).reasonCode, "CONFIGURATION_INVALID");
    assert.equal(databaseClients, 0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of Object.keys(process.env)) if (!(name in previous)) delete process.env[name];
    Object.assign(process.env, previous);
  }
});

test("scoped Preview readiness still requires the actual database contract", async () => {
  const previous = { ...process.env };
  let rpcCalls = 0;
  Object.assign(process.env, {
    QUALIFICATION_SCOPED_APPLICATION: "true", VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk",
    CYBER_SENTINELS_ENVIRONMENT: "staging", CONTROL_PLANE_STAGING_QUALIFICATION: "true",
    CYBER_SENTINELS_PUBLIC_ORIGIN: "https://cyber-sentinels-pr58-acceptance.vercel.app",
    NEXT_PUBLIC_SUPABASE_URL: `https://${staging}.supabase.co`, NEXT_PUBLIC_SUPABASE_ANON_KEY: key("anon"),
    QUALIFICATION_TENANT_ID: "10000000-0000-4000-8000-000000000001", QUALIFICATION_OWNER_ID: "10000000-0000-4000-8000-000000000002",
    QUALIFICATION_RUN_ID: "qualification:readiness-negative",
    QUALIFICATION_APPLICATION_DATABASE_URL: `postgresql://qualification31_login:synthetic@db.${staging}.supabase.co/postgres`,
    API_KEY_PEPPER: "synthetic-readiness-pepper-at-least-32-characters", API_KEY_ROTATION_SECRET: "synthetic-readiness-rotation-at-least-32-characters",
  });
  for (const name of ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_ACCESS_TOKEN"]) delete process.env[name];
  const loadedModule = { exports: {} };
  const mocks = {
    "@/lib/env": { getMissingEnv: names => names.filter(name => !process.env[name]?.trim()) },
    "@/lib/qualification/scoped-application-client": { scopedApplicationBinding },
    "@/lib/public-api/v1/environment": { publicApiEnvironmentMetadata: () => ({ valid: true }) },
    "@/lib/public-api/v1/api-key-crypto": { apiKeyPepperConfigured },
    "@/lib/readiness/project-binding": { verifyRuntimeProjectBinding: async () => ({ valid: true }) },
    "@/lib/readiness/enterprise-trust-registry": { evaluateEnterpriseTrustRegistry: () => assert.fail("Denied RPC must not yield READY") },
    "@/lib/supabase/service-role": { createServiceRoleClient: () => ({
      from: () => { const query = { select: () => query, limit: () => query, then: resolve => resolve({ data: [], error: null }) }; return query; },
      rpc: async () => { rpcCalls++; return { data: null, error: { code: "42501" } }; },
    }) },
  };
  try {
    new Function("require", "module", "exports", source)(id => mocks[id] ?? require(id), loadedModule, loadedModule.exports);
    const response = await loadedModule.exports.GET();
    assert.equal(response.status, 503);
    assert.equal((await response.json()).reasonCode, "API_CONTRACT_UNAVAILABLE");
    assert.equal(rpcCalls, 1);
    process.env.VERCEL_ENV = "production";
    const invalid = await loadedModule.exports.GET();
    assert.equal(invalid.status, 503);
    assert.equal((await invalid.json()).reasonCode, "CONFIGURATION_INVALID");
    assert.equal(rpcCalls, 1);
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in previous)) delete process.env[name];
    Object.assign(process.env, previous);
  }
});
