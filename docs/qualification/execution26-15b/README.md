# Execution 26 Section 15B: local integrated agent evaluation

This workstream adds permanent local integration coverage using real PostgreSQL 17.6, existing Treasury destination-side commit code, existing SWARM CAS persistence, native delegated-action evaluation, authenticated loopback MCP and the pure read-only REPLICANT verifier. All principals, keys, requests and business effects are synthetic. No external payment rail is used.

## Existing coverage reused

- `tests/treasury-sandbox.test.mjs`: signed payment intent, reservations, destination-side revalidation, idempotency, expiry and revocation races.
- `tests/authority-of-record-tenente.test.mjs`, `tests/native-delegated-authority-integration.test.mjs`: delegated authority and MCP boundaries.
- `tests/swarm-delegation-properties.test.mjs`: attenuation properties and containment.
- `tests/replicant.test.mjs`, SDK HTTP and console tests: historical identity, signed evidence, tenant isolation, read-only reconstruction.
- Existing PostgreSQL enforcement workflow and `tests/fixtures/swarm-sql.mjs`: actual migrations and independent database clients.

No separately identifiable Section 15A qualification report was found in the local checkout. Existing Treasury coverage was reused without asserting that Section 15A had passed.

## Missing coverage implemented

`tests/integrated-agent-evaluation-postgres.test.mjs` combines principal proof, authority lineage, canonical request/policy/decision, independently queried destination state and forensic reconstruction in every scenario. It covers the 15 mandatory scenarios plus original-key concurrency, conflicting retry, REVIEW, revocation after legitimate commit, three-agent intermediate revocation, expired/revoked MCP delegation, temporal/financial/execution attenuation, UNKNOWN reconciliation, independent-worker shared budget, untrusted instructions in arguments and tool responses, request-binding and signer-role attacks.

The fixture calls application service entry points, not a copied implementation of the decision or commit logic. MCP travels over a real local HTTP server using the actual adapter and dispatch verification. A separate PostgreSQL client reads destination effects in read-only transactions; an independently keyed destination observer signs those records. Deterministic promise barriers place revocation/expiry/cancellation after ALLOW and before commit. No timing sleep establishes the race result.

The shared authority evaluator now rejects child expiry and numeric-limit expansion or removal. REPLICANT verifies canonical request binding, exact destination count/digests, authority-change ordering and key-role separation. Missing, tampered, contradictory or incorrectly bound evidence remains INCONCLUSIVE. Legacy evidence cannot invent an effect count. English/Spanish console labels cover authority-change evidence.

## Reproduction and CI

Use the existing project dependencies and a dedicated local PostgreSQL instance at 127.0.0.1:55473. Set `TENENTE_LOCAL_PG_PORT=55473`, then run `npm run test:agent-evaluation:postgres`. The harness refuses embedded fallback and creates and drops isolated scenario databases. CI supplies the existing PostgreSQL 17.6 service and synthetic CI password. The existing PostgreSQL workflow runs this command and uploads the matrix and public signed proofs. Ordinary verification workflows retain lint/typecheck/full-suite/build responsibility.

The generated matrix records the exact implementation SHA, tracked-source dirtiness, principal, authority, decision, real destination count, integrity, Replay and REPLICANT results, environment and blocker. Proof JSON contains synthetic signed historical facts, signed destination observations, reports and PUBLIC verification keys; private keys remain only in process memory.

## Scope and limits

- LOCAL REAL DATABASE integration is distinct from full browser/Next.js authentication, hosted SDK/API acceptance and live provider acceptance.
- Controlled destination effects are durable synthetic Treasury ledger entries, not bank or payment-network settlement.
- Identity/authority/policy evidence and native current-state repositories are controlled fixtures; the tests do not establish automatic production historical-bundle capture or an independently operated observer deployment.
- REPLICANT independence here means a pure verifier, separate observer credential and read-only database connection. All processes run on the same local machine.
- Remote CI has not been run: no push, PR update, hosted publication or Production change is part of this local authorization.
- PR144 core and PR145 REPLICANT remain separate. Their code is composed only on the local evaluation branch for integration testing.
- Hosted acceptance is NOT RUN and Production remains NO-GO pending mandatory release gates. This report does not close unrelated Execution 25 SMTP/authentication gates or unprovided Execution 26 sections.

## Actual final execution

Implementation SHA: `319ea7e97dce0ab6b0775eabe728f4517376e7ef`, with clean tracked source at execution. The later evidence commit contains reports only.

- Integrated real PostgreSQL: **33/33 PASS**, 52.096 seconds.
- Existing affected authority/Treasury/REPLICANT regressions: **102/102 PASS**.
- REPLICANT SDK HTTP and console: **3/3 PASS**.
- Full TypeScript check, changed-application ESLint and `git diff --check`: **PASS**.
- All **33 preserved public signed proofs** independently reconstructed in a fresh process with matching report digests.
- Focal logical requests: **15 with one effect, 18 with zero effects, no duplicates**. The untrusted-response scenario first commits one authorised setup payment, then proves zero effects for its unauthorised follow-up.
- REPLICANT: **28 VERIFIED**, **5 expected INCONCLUSIVE** for tampered, missing, contradictory, wrong-request or forged-authority evidence.
- Parent/intermediate revocation, cancellation and parent expiry before commit: **zero effects**; later revocation preserves the legitimate earlier commitment.

Machine-readable results: `docs/qualification/execution26-15b/results.json`.
Matrix: `artifacts/execution26/agent-evaluation-matrix.json`.
Signed synthetic proofs and public verification keys: `artifacts/execution26/proofs/`.
Independent reproduction: `node --import=tsx artifacts/execution26/verify-proofs.mjs`.
TAP output: `artifacts/execution26/integrated-agent-evaluation.tap`, `focused-regressions.tap`, `replicant-surface.tap`.

Remote CI and protected hosted acceptance remain **NOT RUN**. Production remains **NO-GO**. The temporary task-owned PostgreSQL cluster was stopped after verification; existing clusters were not changed.
