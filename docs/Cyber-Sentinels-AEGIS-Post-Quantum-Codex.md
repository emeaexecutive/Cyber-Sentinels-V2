# Cyber Sentinels — AEGIS post-quantum cryptographic assurance execution Codex
Date: 15 December 2026 | Owner: Cyber Sentinels engineering | Status: proposed execution brief, not a production readiness claim.

## Mission
Protect identity, delegated authority, execution decisions, and long-lived evidence against cryptographic erosion. Build crypto-agility and an internal, governed AEGIS assurance capability. Do not restart or duplicate existing work. Do not delay independent release qualification.

## P0 — Reconcile before implementation
- Inspect default branch, active qualification candidates, all relevant open and merged PRs, prior Codex briefs, release receipts and test evidence. Record exact SHA, path, owner, status (absent/partial/implemented/tested/hosted-qualified), and evidence link for every requirement. Search AEGIS, PQC, crypto-agility, ML-KEM, ML-DSA, SLH-DSA, signing, key rotation, passport, authority, receipt, Replay and REPLICANT. Reuse existing names and interfaces where applicable; do not create duplicate agents.
- Inventory algorithms and key purposes across application, SDK, agent identities, delegation chains, decisions, receipts, audit evidence, API tokens, webhooks, databases/storage, backup encryption, TLS, signing services and external provider integrations. Record version, library, owner, key origin, lifetime, retention horizon, dependency, rotation/recovery, and migration priority. Never record credentials, private keys or customer data. Distinguish observed runtime evidence from assumptions and external provider claims. Produce private machine-readable CBOM and risk register.
- Verify provider capabilities and dependencies against current vendor documentation and controlled observations. Do not infer that edge TLS protection secures every upstream hop or historical signature. Record separate confidentiality, authenticity and availability risks. Prioritize long-lived sensitive data and authority/evidence integrity.
- Preserve current release candidates and baseline test results; use an isolated branch/environment. No unauthorized changes to production keys, policies, schemas, vendors, DNS, or live credentials.

## P1 — AEGIS (internal cryptographic assurance agent)
Implement only missing requirements in a bounded, read-only role: inventory discovery, standards/advisory watch, dependency risk, certificate/key lifecycle metadata, downgrade/migration readiness, evidence verifiability, recommendations and alerts. Validate external signals and date/source provenance; treat fetched material as untrusted data. Correlate findings with existing Trust Operations, TENENTE and REPLICANT mechanisms rather than building a parallel control plane.
- Register AEGIS through KYA with a verified service identity, tenant scope, explicit delegation, expiry, revocation and auditable tool permissions.
- TENENTE gates every tool request; deny mutation, credential extraction, cross-tenant access, unapproved outbound transfers, key replacement and unapproved cryptographic policy changes. Human approvals and separately governed workflows are required for material changes.
- Record observations and proposed actions with provenance, confidence, policy version and decision receipts. Preserve tenant isolation and minimize data access. Apply rate limits, timeouts, bounded retries and idempotency. On unknown/errors report INCONCLUSIVE or REVIEW as appropriate, never fabricate proof.
- Integrate read-only views into existing console subject to authorization; EN/ES parity and accessibility. Do not market unqualified features.

## P2 — Cryptographic agility and compatibility
Use an explicit versioned algorithm suite, key identifiers, purpose/domain separation, canonical serialization and signed context binding tenant, principal, delegation, scope, action, nonce, issuance/expiry and policy version where applicable. Prefer established maintained implementations and reviewed standards; no home-grown cryptographic primitives.
- FIPS 203 ML-KEM is key establishment, not signatures; FIPS 204 ML-DSA and FIPS 205 SLH-DSA are signature options. Evaluate libraries for correctness, validation status, side channels, interoperability, package provenance, platform support, operational key custody and performance. A standard algorithm is not proof of FIPS-validated implementation. Monitor additional algorithms without assuming finalized status.
- Establish a compatibility matrix for existing signed artifacts and new versioned formats. Prototype approved hybrid transport where supported and independently evaluate a reviewed dual-signature policy for authority/evidence. Bind both signatures to the same canonical bytes and require all policy-mandated components, with explicit algorithm allowlists; reject unknown/downgraded suites, missing components, substituted keys, invalid versions and ambiguous encodings. Do not silently fall back to classical verification.
- Keep historic verification separate from current authorization: a legacy signature may be valid under historical policy but cannot alone authorize new actions under a stronger current policy. REPLICANT must report signature status, historical key/policy provenance, and evidence limitations. Preserve original immutable bytes and chain links; any migration attestation must append provenance rather than rewrite or retroactively strengthen original proof.
- Evaluate long-term evidence renewal, trusted timestamping, retention, key compromise/revocation and independent verification. Document what cannot be proven if historical keys or algorithms become untrustworthy. No blanket quantum-proof claims.

## P3 — Controlled qualification
Use synthetic non-production identities, credentials and payloads. Run known-answer tests and interoperability vectors against independently maintained implementations. Include positive and negative tests: tampered canonical bytes; wrong tenant, delegation/owner, key, algorithm and policy; stale/revoked identities; replay; cross-tenant access; missing hybrid component; classical fallback/downgrade; mismatched historical metadata; malformed input; bounded resource use; timeouts, retries and idempotency; unknown outcomes; old/new SDK interoperability; key rotation/revocation; immutable evidence continuity and independent Replay. Confirm AEGIS cannot perform unauthorized writes or extract secrets.
Benchmark signature/key/receipt sizes, storage, CPU, p95/p99 latency, memory, concurrency and wire limits versus current baseline. Define acceptable budgets with owners and measure; no invented PASS. Test recovery and rollback with version compatibility and retained verification keys; never disable stronger required policies as a rollback shortcut. Run project typecheck/lint/build, targeted regressions, full CI, database isolation and authorized hosted acceptance as applicable. Preserve actual logs, redacted receipts, and environment/build identifiers.

## Delivery and release gates
1. Reconciliation report + CBOM schema + prioritized gap matrix.
2. Implement missing P0/P1 work in isolated candidate(s), with tests; document deferrals and blockers.
3. P2 experimental compatibility proof, results and threat model; separate deployment authorization from experiment acceptance.
4. Independent cryptographic/security review and operational migration/recovery runbook.
5. One non-force branch/draft PR with exact source SHA, changed files, test counts, failure details, evidence index, deployment impact, remaining gates, owner and next actions. Do not mark hosted or Production qualified without direct evidence and explicit release approval. No merges, production updates or destructive operations from this brief.
6. Report feature-by-feature status and explicit GO/NO-GO based on observed gates. Avoid repeating completed Codex work.

## Indicative schedule (not a delivery assertion)
December 2026–January 2027: P0; Q1 2027: AEGIS and format agility; Q2: controlled PQC/hybrid and historical verification qualification; second half 2027: independently reviewed production migration, only after gates pass.

## References
- NIST PQC standards: https://csrc.nist.gov/Projects/Post-Quantum-Cryptography
- NIST finalized initial FIPS: https://csrc.nist.gov/News/2024/postquantum-cryptography-fips-approved
- NCSC migration milestones: https://www.ncsc.gov.uk/guidance/pqc-migration-timelines
The widely circulated AI/RSA-2048 break allegation is not established public proof. Track verifiable research, not speculation. This work is preventive assurance, not a claim that any existing cryptography has been broken.

**Principle:** Encryption must survive the quantum era. Authority must survive it too.
