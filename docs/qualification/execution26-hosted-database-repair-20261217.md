# Hosted database qualification repair ? 17 December 2026

The approved customer signs in normally. Founder verified the workspace, Dashboard owner access, Operational Entities and API Keys form. SQL independently confirms tenant `04d9e415-235b-4e73-b394-4c856a3e51d4`, owner `13e7c241-e918-4bd5-96a2-e6f83a97d757`, workspace name and owner membership. No client existed at that readback.

Twelve PostgreSQL log entries identify SQLSTATE 42501, denied schema `auth`, function `qualification31.assert_privileges`, line 5. The guard resolved dependency names using `to_regprocedure`, which requires schema access. The restricted role intentionally lacks that access. All 63 pinned dependencies otherwise matched their hashes and owners.

The founder specifically approved `repair-dependency-resolution.sql`; it was applied only to Acceptance Staging. Readback confirms the catalog lookup, no auth schema USAGE, no schema CREATE and no operator SET ROLE. No binding, administrator expiry or Production object changed. The new lookup retains exact signature, owner and body-hash checks.

Post-repair protected preview 9a176ed8cc7453ec375f9947e5718e2f19811edb reports API authentication, canonical persistence, authority, review, rate limiting and key rotation READY. Overall readiness remains 503: ENTERPRISE_TRUST_DOMAIN_REGISTRY_INCOMPLETE. The manifest already permits read-only global trust_domain_versions, but its RLS grants no row visibility to the restricted role. Ten active definitions exist. Separate SELECT-only policies are prepared and await exact founder approval. They do not grant writes or schema access; binding expiry removes visibility.

Two real PostgreSQL regressions pass: inaccessible-schema dependency checks (including body/owner/missing-function drift) and registry RLS visibility/write/expiry boundaries. The existing scoped application suite passes 29 tests. These are local results, not 31-operation hosted acceptance.

Original PR154 failures and post-repair qualification artifacts remain separate. No human decisions, confidence scores or destination receipts were fabricated.

## Post-approval hosted readback

The founder approved the exact registry SELECT policies, which were applied without GRANT or role changes. Protected preview returned HTTP 200 READY at 2026-12-17T14:15:54.363Z; source 9a176ed8cc7453ec375f9947e5718e2f19811edb, request cdg1::iad1::f7jfs-1797516951105-316c94acc13b. The founder independently verified client listing at 15:14 Madrid: No external API clients yet. The canonical alias is still 40e0b4fc; no final candidate promotion has occurred.
