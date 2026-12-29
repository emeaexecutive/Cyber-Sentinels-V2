# Measured qualification and controlled release gates

Candidate is isolated, stacked on frozen commercial source `7c00f37de9539ef776e063d437bbb93463e2b331`. Exact child SHA and changed-file hashes are recorded in the review package. Nothing is deployed or activated. No new PR, API key, operational permission, credential rotation or real financial effect is created.

## New evidence

| Qualification | Actual result | Limit |
|---|---|---|
| Swarm/CIPHER application tests | 20 pass; signed commands/gateway evidence, per-swarm scopes, independent fixture signer checks, pending reconciliation, post-await races and trust/reconstruction gates | Local fixtures, not independent human approval or hardware isolation |
| Native boundary + real PostgreSQL + controlled Treasury destination | Four pass: isolation before dispatch 0 effects; quarantine after admission 0; lost ACK after commit 1 authorised effect; revocation before commit 0 | All synthetic; 0 unauthorised committed effects and 0 duplicate financial effects across these four cases |
| REPLICANT reconstruction | Both interrupted financial outcome receipts report VERIFIED | Read-only reconstruction; does not restore authority or execute a retry |
| Encrypted recovery | Existing GnuPG AES256/OpenPGP archive decrypted and restored with source PostgreSQL stopped; six file hashes verified; schema/RLS, source bytes, synthetic Storage and evidence verified | Two local clusters on one host; no independent custodian or Production data; not a full app-stack recovery |
| Restore execution duration | 10,243.85 ms, decrypt through functional validation | Not incident-to-service RTO or enterprise SLA |
| Recovery point | Capture ended 10:37:55.822570 UTC; measured age 158,450.709 ms at validation; restored 1 of 2 source rows | One row deliberately written after capture is absent; not a guaranteed Production RPO |
| Restored tenant denial | Foreign reads 0; separate additional write test denied with SQLSTATE42501; row count unchanged 1?1 | Additional check reused restored target; no restore replay |
| Negative vault checks | Wrong fixture recovery key, corrupted encrypted content and unsafe archive path all rejected | Partial decrypt output never used; no cryptanalytic objective |
| Hybrid TLS | Pinned-CA TLS1.3 handshake with strict X25519MLKEM768 configuration; classical-only group and foreign CA rejected | Existing Node22.23.1/OpenSSL3.5.7; no group-name API readback, no PQ certificate/receipt-signature claim |
| Actual PQ signature API | ml-dsa-65 rejected with ERR_INVALID_ARG_VALUE | Unsupported available API; no fallback/custom cryptography or runtime upgrade |
| Logical containment | One separately recorded monotonic-time sample; transition and first denied-effect check in containment-measurement.json | Application CAS/signed synthetic gateway only; not physical-network latency |

The synthetic archive uses an ephemeral in-memory fixture passphrase, which is not retained. It is a disposable encryption/restore test, not a usable enduring recovery vault. Independent separately protected key custody is not established by this fixture. The archived source component is the capture-time snapshot; no final full application boot from the archive is claimed. GnuPG's local binary provenance/version requires review before any Production-vault selection.

Initial GnuPG startup failed because its MSYS socket path contained a Windows drive colon. The original capture and failure were preserved; supported cygpath conversion fixed the fixture and the same capture resumed. An initial TLS fixture guard rejected literal-IP normalization; the corrected guard still denies external DNS/addresses. Neither failure is relabelled PASS. Earlier scoped recovery receipts and all failed attempts remain historical evidence.

## Eight requested failure scenarios

| Scenario | Evidence | Disposition |
|---|---|---|
| Cloud unavailable | Missing current authority/revocation source blocks new effects | SCOPED_LOGICAL_PASS; no real cloud outage induced |
| Reachable but untrustworthy provider | Untrusted provider/CIPHER state cannot manufacture ALLOW even with valid signatures | SCOPED_LOGICAL_PASS; provider control-plane takeover not tested |
| Lost connectivity | Explicit bounded independent-mode local eligibility; external/real financial effects denied | SCOPED_LOGICAL_PASS; OS or physical disconnection not performed |
| Database restored independently | Source service stopped; encrypted synthetic archive restored into another cluster | PASS_SYNTHETIC_RESTORE; real independent vault remains BLOCKED |
| Authority revoked during isolation | Application denial plus actual destination-side Treasury revocation before commit | PASS_SCOPED_NATIVE_DESTINATION; undelivered cloud revocation cannot be inferred offline |
| Algorithm declared untrustworthy | Classical/PQ declarations and retired keys reject policy progression; current CIPHER gate denies operations | PASS_POLICY_FIXTURES; actual algorithm breaking is neither attempted nor required |
| Financial interruption before/after commit | Real PostgreSQL/native adapter and signed destination reconstruction, four scenarios above | PASS_SCOPED_SYNTHETIC_FINANCIAL_BOUNDARY |
| Recovery then controlled reconnection | Verified recovery-target requirement, current signed owner/reviewer command, read-only pending observation and reconstruction gate | PASS_LOGICAL_FIXTURE; full-stack and hardware reconnection NOT_RUN |

No aggregate whole-platform PASS is claimed from those scoped results. Legitimate protected financial outcome: 1/1 in the connected lost-ACK case; three expected prevention cases have zero committed effects. Scenario runtimes are not containment latency. Model-weight training is NOT_RUN.

## Consolidated remaining actions

1. **Independent vault custody:** designate authorised backup and recovery-key custodians and an approved existing independent storage/retrieval target. Supply identities/location/control metadata, not passwords or private keys. Same founder laptop/volume/account is insufficient. No infrastructure purchase is authorised.
2. **Fresh real-data recovery:** authorise and verify provider/outbound containment plus baseline preservation for existing target pfjxykeemcyqgmrzbjmc; establish the existing masked read-only source access and original Storage capture. Restore requires a separate approved scope; prior target counts are not containment evidence.
3. **Runtime completeness:** provide approved offline application/dependency/container artifacts and a functioning isolated container/runtime target. Docker was not available via PATH or the checked standard location. Original October restore success is preserved, not repeated or promoted to a current full-platform recovery.
4. **Customer gateway/safety:** approve a bounded non-Production adapter and safety case; qualify actual egress observation, destination epoch fencing, failure state, critical-segment exclusion and controlled reconnection. Logical fixture success cannot prove physical isolation or retract an in-flight commit.
5. **Cryptographic migration:** independently review immutable verification policies, actual root/custodian separation and trusted historical timestamps; supply an approved vetted application PQ signature verifier/provider. Strict TLS hybrid interoperability does not replace those gates. No key retirement/rotation or policy activation is performed.
6. **Independent review and publication:** appoint an authorised independent technical reviewer; publish/run exact-head CI only within separately authorised boundaries, and obtain separate activation/deployment approvals. No reviewer approval, remote CodeQL result or Production GO is invented.
7. **Existing release gates:** PR158 hosted acceptance, owner revocation/current runtime scope, OIDC, contained recovery and founder assessment closure remain separate. PR159's existing website-only rollout package remains independent and unchanged.

The private Academy retains its existing pinned programme, historical results and daily lock. New resilience specifications are data-only and new qualifiers are manually executed isolated tests; automatic inclusion requires reviewed pinned adapters and the existing signed TENENTE/CIPHER/REPLICANT candidate gates. Proposed Sovereign Resilience commercial offerings are assessments, qualification and reporting tied to these exact evidence limits, with no approved price, live charging or public capability publication.
