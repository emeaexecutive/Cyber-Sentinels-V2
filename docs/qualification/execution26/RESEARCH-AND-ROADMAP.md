# Execution 26 research and implementation decisions

Reviewed 8 December 2026. Research informs the existing application; no upstream notebook, prompt, agent framework or Python dependency was adopted.

## Packt upstream

Repository: https://github.com/PacktPublishing/Building-Agentic-AI-Systems-Second-Edition
Inspected commit: `8b0461b8099392c5ff77bbe1d7cf3fcef0a9837c`.
License: MIT, copyright 2026 Packt. If code is later copied or distributed, preserve the license and copyright notice. This work maps testing concepts to existing application code rather than copying educational implementations.

Notebook cell indexes below are zero-based in the pinned notebook JSON.

| Notebook and cells | Reviewed concept | Existing application application / qualification |
| --- | --- | --- |
| `chapter_03_harnesses_loops.ipynb`, 8, 10, 12, 20, 28 | Loop termination, budgets, repeated calls, checkpoint/resumption | Reuse SWARM quotas, persisted UNKNOWN and original idempotency keys; destination-state reconciliation rather than blind retry. Section15B covers loop/cancellation and durable shared budgets. |
| `chapter_05_mcp_implementation.ipynb`, 27, 29 | Validation, authenticated tools and retries | Existing native delegated evaluator and signed HTTP/MCP adapter. Side-effectful Treasury calls retry only with the original logical request; no generic educational retry wrapper adopted. |
| `chapter_06_mcp_security_performance.ipynb`, 5, 7, 9, 13, 15, 17, 23 | Parameter validation, tool-description poisoning, caching/pooling, latency metrics | Tool descriptions/responses cannot confer authority. Native current-state checks remain uncached. Added real PostgreSQL/MCP latency distributions, throughput and Node CPU/RSS; do not treat caching as a safe substitute for current revocation. |
| `chapter_07_a2a_fundamentals.ipynb`, 14, 16 | Discovery and candidate selection | Registry/discovery is not delegated authority. Reuse current KYA enrollment and TENENTE SWARM lineage, not agent-card self-assertions. |
| `chapter_08_building_with_a2a.ipynb`, 16, 19, 21, 23, 25, 29, 33, 35 | Sequential/parallel handoffs, human approval, bearer/OAuth/API key security, RBAC | Preserve parent scope/expiry/financial limits and current revocation through every handoff. Existing deterministic barriers and independent PostgreSQL worker tests retained. |
| `chapter_10_agent_evaluation.ipynb`, 6, 23, 25, 27, 29 | Completion metrics, evidence-aware evaluation and regression gates | A model judge does not establish a payment effect. Signed decision, actual authenticated destination state and read-only REPLICANT remain three independently checked layers. |

Dependency assessment: requirements name Python 3.13 and pinned model SDKs, LangGraph/LangChain/CrewAI, MCP, A2A, databases and notebook tools. The inspected checkout has no `uv.lock`, despite requirements comments referring to one. MCP requirements pin 1.28.1 while notebook setup comments request 2.x. These are reproducibility/compatibility concerns for adoption, not vulnerabilities established in Cyber Sentinels. No packages installed, application framework replaced or provider credentials introduced.

## December 2026 cryptographic research

Founder-supplied reporting: [Axios Dec 3](https://www.axios.com/2026/12/03/tech-giants-join-us-in-urgent-encryption-warning), [Axios Dec 2](https://www.axios.com/2026/12/02/nsa-ai-encryption-upgrade-warning), [Axios Dec 5](https://www.axios.com/2026/12/05/openai-anthropic-odni-ai-encryption-fears). These establish the reporting timeline; technical conclusions below use primary sources.

- [NIST Dec 3 statement](https://www.nist.gov/pqc/nist-statement-implications-recent-research-cryptographic-security): NIST remains confident in its PQC standards and calls for accelerated, risk-prioritized transition. This supports inventory and agility work, not an assertion that Ed25519 or RSA has been practically broken.
- [NSA Dec 2 statement](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/NSA-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/): national-security-system migration guidance emphasizes inventories and migration capacity. It is not proof of a compromise of this application.
- [Anthropic/OpenAI Dec 5 statement](https://www.anthropic.com/news/joint-statement-cryptography): separates research disclosures and government coordination from an immediate operational exploit. Treat announced mathematical progress separately from a demonstrated attack on deployed application keys.
- [Cloudflare analysis](https://blog.cloudflare.com/pq-is-still-safe/): the described quantum lattice attacks are theoretical and impractical at deployed parameters. That assessment does not establish indefinite security or eliminate the need for migration planning.
- [Cloudflare Project Quantum Leap](https://blog.cloudflare.com/project-quantum-leap/): a provider-announced 2027 migration timetable, not qualification evidence for Cyber Sentinels. Transport key exchange, certificate authentication and application receipt signatures are separate surfaces.
- [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final): standardized ML-DSA is the pilot reference. A local OpenSSL implementation test is not FIPS module validation or independent certification.

Implemented mitigation: lifecycle-aware receipt signing/verification, immutable original financial receipts, explicit historical provenance, strict algorithm/key-purpose binding and uncertainty for unanchored compromised keys. No Production key or algorithm was changed.

## CryptoLabe reference for CIPHER

[Cloudflare CryptoLabe article](https://blog.cloudflare.com/ai-driven-cryptography-discovery/) describes repository discovery, deeper contextual investigation and engineer review. It explicitly notes incomplete coverage and a missing ground-truth evaluation dataset. CIPHER therefore emits source-linked candidates for review, combines AST discovery with a reviewed inventory and separates provider-managed infrastructure from application code. It does not claim exhaustive coverage or permit discovery text to execute changes.

Public prompt research: https://github.com/cloudflare/crypto-discovery-prompts, inspected commit `041f9dd528bd9e7e892eb1d18aa17e1af21d69bd`, Apache-2.0. No prompts copied or invoked. If later adopted, preserve license/notice obligations and review outbound source-code disclosure. The published prompts are not the complete internal CryptoLabe system.

## Algorithm agility and 2027 roadmap

December 2026: complete reviewed source inventory; qualify operational Ed25519 rotation and historical public-key continuity; distinguish retired and compromised keys; retain strict v1 algorithm binding. Deploy lifecycle metadata only through existing approved custody and trust configuration. Legacy contexts remain mathematical-signature verification until explicitly migrated.

First authorized hosted milestone: use the existing protected Staging application, authenticated owner and normal Treasury route. Qualify runtime public-key registry, real durable provenance/anchors, original receipts across restart, secret custody, operational revocation and independent review. This local work does not substitute for hosted acceptance.

2027 isolated pilot: compare Ed25519 and ML-DSA-65 native signing/verification latency, signature/public-key/receipt size and storage projections. Require both signatures for explicitly hybrid v2 evidence; no fallback to one valid signature. Keep v1 Ed25519 historical verification under its explicit historical policy. Existing v1 SDK/schema compatibility is a demonstrated gap; pilot format is not application-enabled.

Before migration: define version negotiation, key purpose/tenant registry, archive/anchor custody, SDK parsing and size limits, Web/Node verification support, database/backups/index impact, provider interoperability, rollover windows, compromise response and downgrade-resistant rollback. Obtain independent cryptographic review and exact-version interoperability evidence. Rollback disables new pilot issuance while preserving original v1/v2 evidence and each format's verification policy; never re-sign old records.

Production: separate explicit approval, compatible clients, reviewed key-management procedure, exact hosted qualification and staged rollout. No Production PQ security claim follows from Cloudflare's roadmap, a local native implementation, or transport negotiation.

## Runtime/dependency review item

The isolated pilot uses official Node 24.23.0 LTS (30 November 2026), OpenSSL 3.5.9, with archive SHA-256 verified against the official HTTPS checksum list. The release signature was not independently checked. No FIPS module validation is asserted. Application qualification uses existing Node22.23.1/OpenSSL3.5.7; app dependencies were not updated (Next15.5.29, JOSE6.2.12, SupabaseJS2.112.2, SupabaseSSR0.12.4).

The [official Node security announcement](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases), updated 2 December, schedules security releases for 22.x/24.x/26.x on or shortly after 9 December, with highest severity HIGH. As of this 8 December review, exact fixes/impact need release-day assessment; do not claim these runtimes are vulnerability-free or conflate the announcement with a practical signature break. Reassess the exact deployed runtime, patch compatibility and qualification when details are public. No speculative automatic upgrade or Production mutation performed.
