# Cyber Sentinels TypeScript SDK

Status: **UNPUBLISHED, repository-local, Node 22 only**. Do not install this package from a public registry.

Repository-local, unpublished SDK v0.1.0 for server-side external agents. It uses Bearer API
keys, exposes ALLOW/REVIEW/DENY without collapsing them, and never executes
customer code. See `/developers/quickstart` in the Cyber Sentinels product for
the complete Agent Gamma flow.

This package is not published to npm. Inside this repository, install the
example's `file:../../packages/cyber-sentinels-sdk` dependency with
`npm --prefix examples/agent-gamma install`. Do not use
`npm install @cyber-sentinels/sdk` until a real publication is announced.
Public V1 documentation does not declare a standalone SDK download channel;
having the supplied repository is therefore an onboarding prerequisite.

## Customer workload identity

Tenant owner/admin API keys manage workload bindings. Obtain the workload
access token separately from the operator-pinned issuer and pass it only to
the decision call; the SDK does not acquire or persist workload credentials.

```ts
const binding = await cs.agents.registerWorkloadBinding(agentId, {
  subject: "synthetic-test-workload",
  scopes: ["trust:request"],
  expires_at: "2026-12-31T23:59:59Z",
});

const decision = await cs.workloads.requestDecision(
  agentId,
  workloadAccessToken,
  {
    action: {
      type: "read_repository",
      target: "repository:a",
      purpose: "deployment_evidence_review",
      environment: "staging",
    },
  },
  crypto.randomUUID(),
);
if (decision.decision !== "ALLOW") throw new Error(`Stop execution: ${decision.decision}`);
```

The administration methods use the API key; `workloads.requestDecision`
replaces it with the supplied short-lived OIDC token for that request. The
server verifies issuer, audience, tenant, workload, expiry, signature, and
scope. `REVIEW` and `DENY` do not authorize execution.

```ts
import { CyberSentinels } from "@cyber-sentinels/sdk";

const cs = new CyberSentinels({
  apiKey: process.env.CYBER_SENTINELS_API_KEY!,
  baseUrl: process.env.CYBER_SENTINELS_BASE_URL!,
  timeoutMs: 10_000,
});

const result = await cs.decisions.create(request);
if (result.decision !== "ALLOW") throw new Error(`Stop execution: ${result.decision}`);

await cs.evidence.submit({
  provider: {
    key: "self",
    class: "APPLICATION_SIGNAL",
    event_id: "runtime-event-001",
    finding: "TOOL_CALL_POLICY_FINDING",
  },
  type: "RUNTIME_SECURITY_OBSERVATION",
  subject: { type: "AI_AGENT", id: request.operational_entity_id },
  evidence: { tool: "mcp:warehouse", observation: "BLOCK" },
});

await cs.outcomes.submit({
  transactionId: result.transaction_id,
  outcome: "SUCCEEDED",
  evidence: {
    destination: "repository:a",
    target: "repository:a",
    reference: "destination:event-001",
  },
});

await cs.agents.authority(request.operational_entity_id);
await cs.transactions.get(result.transaction_id);
await cs.transactions.receipt(result.transaction_id);
await cs.transactions.replay(result.transaction_id);
```

Public evidence submissions are `AGENT_ASSERTED`, not independent provider
findings and not Cyber Sentinels decisions. `authorize()`
returns the canonical decision and never executes the customer action.
The compatibility facades (`agents.register`, `trust.authorize`,
`trust.getTransaction`, `authority.get`) remain available in V1.

Registration creates identity state only. Ed25519 proof may establish current identity, but `VERIFIED` is not independently `AUTHORIZED`; an owner/admin principal must separately grant a bounded, expiring authority version through the governed authority API.

Authority and a prior `ALLOW` are never permanent facts. A later consequential action needs a new decision and idempotency key. Use `context.previous_transaction_id` only to compare T2 with T1, and optionally pin the expected `authority_version`/`policy_version`; those client values are not proof. Inspect `result.consequence_time` for the exact intent, server-resolved current conditions, consequence, historical comparison, and the invariant `previous_allow_standing_authorization: false`.

## Errors, cancellation, and rate limits

The SDK exports `AuthenticationError`, `PermissionDeniedError`, `ConflictError`, `RateLimitError`, `ServerError`, `TimeoutError`, and the base `CyberSentinelsError`. Safe errors expose `code`, HTTP `status`, `correlationId`, and (for 429) `retryAfter`. They never contain the API key.

```ts
import { CyberSentinelsError, RateLimitError } from "@cyber-sentinels/sdk";

const controller = new AbortController();
try {
  const result = await cs.decisions.create(request, {
    signal: controller.signal,
    timeoutMs: 5_000,
    onResponse(meta) {
      console.log({ status: meta.status, remaining: meta.rateLimit.remaining, resetAt: meta.rateLimit.resetAt });
    },
  });
  if (result.decision !== "ALLOW") throw new Error(`Stop execution: ${result.decision}`);
} catch (error) {
  if (error instanceof RateLimitError) {
    // Honor error.retryAfter, then retry with bounded backoff.
  } else if (error instanceof CyberSentinelsError) {
    // Log only error.code and error.correlationId.
  }
  throw error;
}
```

For a timed-out decision, retry the unchanged request with the same idempotency key. DNS failure, timeout, 429, 500, and 503 are unavailable states, never `ALLOW`. `REVIEW` is a completed decision but does not permit execution. An approved governed review is subsequent evidence and still requires a new canonical evaluation under current conditions.
# Production signed control-plane heartbeat

After registering a signed manifest, completing native identity proof and granting current Production authority, use the registered Ed25519 key:

```ts
const heartbeat = await signHeartbeat({
  agent_id: agent.agent_id,
  credential_id: credential.credential_id,
  event_id: crypto.randomUUID().replaceAll("-", ""),
  issued_at: new Date().toISOString(),
  environment: "production",
  authority_id: authority.authority_id,
  policy_id: "external-agent-trust-v1",
  policy_version: "0.2.0",
}, tenantId, "https://www.cybersentinels.com/api/v1", privateKey);
const observation = await cs.agents.heartbeat(agent.agent_id, heartbeat);
```

Import `signHeartbeat` from the SDK alongside `CyberSentinels`. The API key needs `agents:verify` and must own the agent binding. Tenant and audience are signed context, resolved independently by the server; neither is accepted as a body field. The endpoint accepts heartbeats at most 120 seconds old or 30 seconds ahead. Evidence lasts at most 300 seconds, capped by every current baseline expiry. Duplicate event IDs return `409 HEARTBEAT_REPLAY`; send a newly signed event for a new observation.

The response references two atomically stored records with provenance `CYBER_SENTINELS_CONTROL_PLANE_VERIFIED`. Configuration means an authenticated signed declaration. Monitoring means an observed, signed control-plane heartbeat. Neither asserts independent runtime attestation or downstream execution. Every decision rechecks the current baseline; a prior heartbeat cannot authorize after credential, manifest, authority or policy changes.

For curl, create `heartbeat.json` with the SDK or an equivalent Ed25519 signer, then submit it with the same tenant-scoped key:

```sh
curl --fail-with-body -X POST "$CYBER_SENTINELS_BASE_URL/api/v1/agents/$AGENT_ID/heartbeat" \
  -H "Authorization: Bearer $CYBER_SENTINELS_API_KEY" \
  -H 'Content-Type: application/json' --data-binary @heartbeat.json
```
# Optional incident evidence (V2 Staging foundation)

Explicit new scopes are required: `incidents:write`, `incidents:read`, `evidence:export`. Existing keys are unchanged. Use `cs.incidents.open`, `.append`, `.get`, `.replay` and `.export`. Evidence uploads still use `cs.evidence.submit`; execution observations, per-layer outcomes and purpose observations must match the referenced evidence type, timestamp, digest and claims. `context` values remain attributed assertions. An incomplete package is a draft. Export readiness is not regulatory approval or independent verification.

## Opt-in swarm runtime heartbeat (not Production-qualified)

Use `signSwarmHeartbeat` with the operator-enrolled Ed25519 runtime key, then submit the envelope using `cs.agents.heartbeat(memberId, envelope)`. Claims are `domain: "cyber-sentinels:swarm-heartbeat:v1"`, the exact API `audience`, `tenantId`, `memberId`, current credential `version`, increasing `sequence`, and Unix milliseconds `at`. The API client must own the existing agent binding. The server independently checks all bindings and 30-second freshness. A revoked/suspended member cannot renew; restoration requires a different authorized human and a new public-key enrollment. This signed declaration is not remote attestation or proof of execution. The environment must explicitly enable swarm enforcement.


### Proposed commercial owner-session interface

The isolated commercial candidate adds `CommercialSessionClient` for an existing authenticated owner/admin browser session. It does not accept an operational API key or expand `trust:read`.

```ts
import { CommercialSessionClient } from '@cyber-sentinels/sdk';
const billing = new CommercialSessionClient({ baseUrl: window.location.origin });
const summary = await billing.summary();
// Only approved existing test contracts/customer/prices; disabled by default:
const checkout = await billing.testCheckout({
  plan: 'developer', interval: 'month', requestId: crypto.randomUUID(),
});
```

The caller must validate returned JSON and use the supported interface; missing sessions and auth redirects fail closed. An UNKNOWN checkout cannot create another session. Billing entitlements never grant operational permissions. The SDK is not published by this change. Hosted metering integration and external Stripe qualification remain separate activation gates.
