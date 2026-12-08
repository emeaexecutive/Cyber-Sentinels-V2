# Execution 26 key lifecycle and historical evidence

## Implemented local controls

The existing Ed25519 receipt envelope remains `authority-receipt-signature-v1`. Algorithm, key identifier, tenant, receipt identifier and canonical payload digest remain signature-bound. Unknown identifiers, unsupported algorithms, algorithm confusion, altered payloads and downgrade attempts fail closed. Receipt signatures attest evidence; they do not themselves grant execution authority.

`AUTHORITY_RECEIPT_KEY_POLICY_JSON` optionally adds strict public lifecycle metadata to the existing operator environment or mounted-secret signer. The loader binds tenant, key identifier, purpose and public-key fingerprint. ACTIVE alone permits fresh signing. RETIRED and COMPROMISED do not. `freshKeyPolicy` similarly enforces active status for a fresh-verification consumer. The raw verifier without that option remains mathematical-signature verification for historical compatibility; it must not be interpreted as fresh authorization.

REPLICANT's existing operator public-key registry may be accompanied by `REPLICANT_RECEIPT_KEY_POLICIES` and `REPLICANT_HISTORICAL_KEY_ANCHORS`. These are operator-controlled configuration, not receipt-supplied values. Metadata must cover every configured public key and bind each key's fingerprint. Policy/anchor configuration is bounded, public-only, strict and fails closed if malformed or incomplete. Anchors are keyed by the SHA-256 canonical digest of the complete original evidence record, including its signature, and include an independently established observation time and provenance reference.

A retired historical key requires a trusted observation before retirement and an event inside its validity interval. A compromised key with a known compromise time requires independent provenance predating both compromise and any retirement cutoff. Unknown compromise time, absent provenance, late observations or mismatched metadata produce INCONCLUSIVE. An evidence record's own claimed timestamp cannot supply this provenance. Mathematical integrity remains separately visible.

Reports explicitly identify `LIFECYCLE_ENFORCED` versus `LEGACY_SIGNATURE_ONLY`. This prevents a legacy signature check from being presented as lifecycle qualification. Local operator-fixture anchors prove policy behavior; they do not establish an operational trusted timestamping service, immutable archive or provider-held checkpoint.

Treasury now persists each original financial event signature in the same SWARM CAS transaction as its event/effect. Export uses the active signer for a new checkpoint while preserving original event signatures and key identifiers. Events lacking an original saved receipt are explicitly `EXPORT_ATTESTATION_ONLY`; they are not represented as historical signatures. The checkpoint binds event receipt bytes and provenance labels. Existing unsigned provenance exports remain verifiable only in their original legacy form.

## Owner-governed operational procedure

1. Inventory affected evidence formats, consumers and custody. Approve an exact new identifier, owner, tenant, purpose and active interval. Keep the existing signer mechanism; do not generate or paste keys into reports or chat.
2. Prepare new private material in the existing approved secret custody. Record only authenticated PUBLIC verification material and its fingerprint. No provider or Production mutation is authorized by this local workstream.
3. Preserve original receipts and independently authenticated observation/checkpoint provenance before retirement. Review retention and disaster-recovery obligations for old public keys and trust metadata.
4. Under a separately authorized deployment change, activate the new signer and complete metadata together. Stop fresh use of the retired key in every issuer and verifier; receipt policy alone does not migrate SWARM commands, OIDC, webhooks or provider infrastructure.
5. Qualify normal Treasury through the authenticated application entry point before and after rotation, exact one-effect counts, rejection of the old key for fresh actions, restart persistence, destination receipts, Replay and REPLICANT under both generations.
6. On compromise, stop fresh use and establish the earliest reliable compromise bound. Apply the conservative policy to each historical receipt; do not automatically trust all old signatures or invalidate all history without evaluating provenance. Preserve originals.
7. On rollback, restore only an approved ACTIVE signer with supported clients and explicit trust policy. A retired or compromised key is not a valid rollback signer. Never re-sign original history to conceal provenance.

## Scope

These controls and rotation are implemented and tested locally with in-memory synthetic keys, real PostgreSQL and the existing local Treasury HTTP/SDK entry point. Production configuration and keys are unchanged. Existing deployment configuration has not been activated or remotely certified. Hosted acceptance requires separate authorization, an authenticated owner, durable trusted key metadata/anchors and operational custody review.
