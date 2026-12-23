import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { CyberSentinels, PermissionDeniedError } from "../packages/cyber-sentinels-sdk/src/index.ts";
import { syntheticInvestigation } from "../lib/replicant/fixtures.ts";
import { investigationBody, investigateRequest, canonicalHistoryProjection } from "../lib/replicant/service.ts";

test("SDK performs real HTTP verification, isolated simulation, canonical read and tenant denial through the actual shared service", async t => {
  const f = syntheticInvestigation(), requests = [], key = "cs_test_replicant_synthetic_only";
  const server = createServer(async (req, res) => {
    requests.push({ method: req.method, path: req.url, authorization: req.headers.authorization === `Bearer ${key}` });
    res.setHeader("content-type", "application/json"); res.setHeader("x-cyber-sentinels-api-version", "2026-08-29");
    if (req.headers.authorization !== `Bearer ${key}`) { res.writeHead(401); res.end(JSON.stringify({ error: { code: "AUTHENTICATION_REQUIRED" } })); return; }
    try {
      let output;
      if (req.method === "POST" && req.url === "/api/v1/replicant/investigations") {
        const parts = []; for await (const part of req) parts.push(part);
        const request = new Request("https://synthetic.invalid" + req.url, { method: "POST", headers: { "content-type": "application/json" }, body: Buffer.concat(parts) });
        output = investigateRequest(await investigationBody(request), f.context);
      } else if (req.method === "GET" && req.url === "/api/v1/replicant/transactions/synthetic-transaction") {
        output = canonicalHistoryProjection(f.context.tenantId, "synthetic-transaction", { decision: "ALLOW" }, { events: [] });
      } else { res.writeHead(404); res.end("{}"); return; }
      res.end(JSON.stringify(output));
    } catch (e) { res.writeHead(e.status === 404 ? 403 : e.status ?? 500); res.end(JSON.stringify({ error: { code: e.code ?? "FAILED", message: "Request denied safely." } })); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const client = new CyberSentinels({ apiKey: key, baseUrl: `http://127.0.0.1:${server.address().port}` });
  const before = JSON.stringify(f.bundle);
  const verified = await client.replicant.investigate(f.bundle);
  assert.equal(verified.report.status, "VERIFIED"); assert.equal(verified.report.reconstructedDecision, "ALLOW");
  const simulated = await client.replicant.investigate(f.bundle, { allowedActions: [], reviewActions: [], deniedActions: ["inspect"] });
  assert.equal(simulated.simulation.decision, "DENY"); assert.equal(simulated.simulation.executable, false);
  assert.equal(JSON.stringify(f.bundle), before);
  assert.equal((await client.replicant.transaction("synthetic-transaction")).status, "INCONCLUSIVE");
  await assert.rejects(() => client.replicant.investigate({ ...f.bundle, tenantId: "another-tenant" }), PermissionDeniedError);
  assert.equal(requests.length, 4); assert.ok(requests.every(r => r.authorization));
  assert.deepEqual(requests.map(r => r.method), ["POST", "POST", "GET", "POST"]);
  assert.ok(requests.every(r => !/execute|revoke|approve|outcomes/.test(r.path)));
});
