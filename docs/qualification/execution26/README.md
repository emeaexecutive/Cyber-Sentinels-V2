# Execution 26 consolidated implementation evidence

Base: `2256a27ca5ec289b61aeaf428cb0341b319a0d46` (previous Section15B evidence commit). This continuation remains isolated on `codex/execution26-crypto-assurance`; PR144 core and PR145 REPLICANT remain separate and unchanged. Publication and external/Production configuration changes have not been performed.

- `master-ledger.json`: retained master requirements, all 31 hosted API operations, release blockers and narrower local qualification.
- `cryptographic-inventory.json`: 21 reviewed application/provider surfaces, algorithms, identifier references, owners, purposes, source locations, evidence, lifecycle and migration requirements. No private values.
- `RESEARCH-AND-ROADMAP.md`: pinned Packt notebook/cell research, licenses/dependency assessment, December primary guidance, CryptoLabe reference and 2027 ML-DSA migration gates.
- `KEY-LIFECYCLE-RUNBOOK.md`: existing signer custody, active/retired/compromised rules, historical provenance, immutable receipts and operational rotation procedure.
- `release-readback.json`: fresh read-only PR144/145 state and absence of approving independent human review.

Application changes extend the existing receipt signer, Treasury, REPLICANT and SI/SOC infrastructure. No new agent framework, Production cryptography migration or extra provider infrastructure was introduced. CIPHER discovery is read-only and source-linked; local engine review requires existing Ed25519 agent proof and a valid tenant/delegation graph. It has no consequential execution ports.

Permanent commands:

- `npm run test:crypto-lifecycle`: unit/controlled-dependency security tests, not hosted proof.
- `npm run test:treasury-lifecycle:postgres`: real PostgreSQL, existing Treasury HTTP entry point and local SDK; scenarios A-D plus rotation/compromise/provenance.
- `npm run test:agent-evaluation:postgres`: previous 33 integrated scenarios with actual controlled destination effects.
- `npm run test:mcp-performance:postgres`: sequential and independent-worker MCP observations, actual ledger counts and independent reconstruction; not an SLA/load qualification.
- `npm run cipher:discover`: read-only AST discovery, stdout references only; no source text or credential values emitted. Review wrappers, providers, dynamic code and storage separately.
- `tmp/ml-dsa-runtime/node.exe tools/crypto/ml-dsa-pilot.mjs`: isolated official Node24/OpenSSL native pilot; runtime provenance retained under crypto artifacts. Existing Node22 application and v1 SDK receipt schema do not support ML-DSA. This command is not deployed or executed automatically in application CI.

The existing PostgreSQL workflow runs lifecycle/CIPHER units, Treasury rotation, secured MCP measurements and integrated evaluation, uploading public signed evidence. Remote CI is not claimed until publication is separately authorized.

Final exact-SHA result files will be preserved under `artifacts/execution26/crypto/` and summarized in `results.json`. A later evidence-only commit does not change the tested source.

Production remains NO-GO while SMTP delivery, normal customer onboarding, 31 authenticated hosted operations, SDK acceptance, fresh recovery and required human review remain unresolved. Research does not replace these gates.
