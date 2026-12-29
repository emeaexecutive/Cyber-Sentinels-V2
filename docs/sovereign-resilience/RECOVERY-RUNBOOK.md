# Governed recovery and controlled reconnection

This is a review runbook. No listed step authorises a Production disconnection, credential rotation, policy change, capture, restore, infrastructure purchase or deployment. The local qualifier accepts only synthetic data and owned loopback PostgreSQL clusters.

## Before capture or incident operation

Record the incident, tenant, affected dependencies, trusted communication channel, accountable operator and independent reviewer. Reconcile all in-flight business-operation identifiers and destination outcomes. An interrupted HTTP response is not a failed transaction; UNKNOWN must not be blindly resent.

Obtain approved backup and key custodians, independently controlled retrieval location, a vetted encryption implementation/version and an independently pinned signing/manifest trust anchor. Keep decryption credentials, source credentials and encrypted content separate. Two folders on one laptop do not establish independence. Do not copy secret environment values into source/configuration manifests or request them in chat.

Bind backup scope to approved database snapshot, original Storage bytes/metadata and capture/quiescence evidence. Include schema, RLS/ACLs/roles/extensions, source refs/bundle, dependency locks and offline caches/images, configuration names/scopes, policy versions, trust roots/public metadata and evidence journals. A dump does not contain object payloads. Capture start/end bound the point; concurrent object changes require reconciled quiescence/version evidence. Preserve previous archives and failed attempts.

The existing target pfjxykeemcyqgmrzbjmc is not an empty disposable database. Preserve its newer baseline before any separately approved replacement. Prior counts and absence of pg_net do not prove Auth/SMTP/webhooks/provider/outbound containment; cron.launch_active_jobs=on was observed. Do not run a fresh production-data capture or restore until those gates and the intended masked read-only access are verified.

## Isolated restore

1. Record approved target identity, exact source/archive/manifest hashes, reviewed compatibility profile and encryption/tool provenance. Reject unreviewed archive versions.
2. Verify target containment independently: no production routing/aliases, no source credentials, external egress denied, Auth/email/webhooks/cron/network extensions/providers disabled or absent as appropriate, no real financial destinations. Changes need their own authorisation. Host/firewall controls and application mocks are different evidence.
3. Retrieve the encrypted archive without relying on the affected provider's live account/control plane. Obtain its independently protected recovery key through the approved custody process; never place it in the archive or logs.
4. Decrypt into quarantined temporary storage with a vetted tool. Require successful exit and authenticated integrity/independently pinned manifest before using plaintext. A failed decrypt may leave partial output: never parse, restore or trust it. Reject path traversal, links, unexpected files and unbound metadata before extraction.
5. Restore only into the verified isolated target. Verify data counts/digests, schema and ownership, RLS/tenant denials, write restrictions, object payloads/metadata and evidence reconstruction. Apply only the separately reviewed isolated hardening profile; do not silently repair Production policies.
6. Measure retrieval, human/key-release delay, decrypt, restore, validation and service readiness separately. End-to-end service RTO includes incident and approval time; decrypt-to-validation duration alone is not full RTO. Record capture age and known committed data loss; do not call backup age a guaranteed RPO.
7. Preserve results, failed attempts, source bindings and precise limits. Stop owned test targets and fixture agents. Retain recovery records under approved access/retention policy.

## Unknown connectivity state and reconnection

Persist transition intent and epoch before gateway I/O. During pending/unknown outcomes, native admission and dispatch deny effects. Never repeat an uncertain external adapter command automatically. Supported reconciliation reads a fresh authenticated terminal gateway observation, records it, and leaves logical QUARANTINED. It does not claim physical isolation or reconnect. A distinct newly signed, current-scope owner/reviewer command is needed to reopen connectivity.

Before reconnection, verify target integrity, independently reviewed trust roots, current revocation/authority state, trusted time and policy versions. Reconcile every UNKNOWN payment with destination evidence and stable business IDs. Missing authority or a declared-untrustworthy algorithm/key blocks progression; old self-reported timestamps are not independent historical proof. Restore expected callbacks only in a separately approved bounded sequence, observe actual effects, and retain an immediate restrictive rollback.

No network reconnection event automatically returns the system to CONNECTED. No lease renewal, credential replacement, permission expansion or real payment is permitted by a connectivity mode. Physical/safety-critical gateway integration remains unsupported in this fixture profile and requires a customer-approved safety case, scoped adapter, independent review and separate authorisation.

## Rollback

The candidate is not activated. Revert its application integration if later staging finds a defect; preserve immutable transition journals, original receipts, pinned policies and unknown outcomes. An old binary or policy must not reactivate retired keys or bypass the newer deny state. For an activated adapter, rollback must first verify restrictive gateway state and review destination in-flight effects; application rollback cannot undo a committed destination transaction.
