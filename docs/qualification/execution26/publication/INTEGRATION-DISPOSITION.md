# Execution 26 publication and integration

Preserved implementation: 682a980832617c5526c4676e16f9ed26771b0db9. Evidence: 4abda5dc5e54c33335c54e5fe191f6d2b6c6957b. Base: 2256a27ca5ec289b61aeaf428cb0341b319a0d46.

Fresh remote heads: PR144 = fa7e99ddb10af1b9ad29db0dc8f69adafe9f5efc; PR145 = 54a3cbb48f7726a951b7602234e54af508fd4a1a. PR144 is an ancestor of the tested candidate. PR145 changes were cherry-picked under 1d24020f and 13ec192c; the original PR145 commit is not an ancestor. Common ancestor with PR145: f831bd645d3766ef7f1c9a336d6ea6b1da47629b.

Publish existing codex/execution26-crypto-assurance without force. Create a DRAFT INTEGRATION-ONLY PR targeting the PR144 release branch for exact-head remote CI. Do not merge this composition as a shortcut around separate REPLICANT qualification, core review or Production gates. PR144 and PR145 remain unchanged.

Core: authority attenuation, existing signer lifecycle/custody, original Treasury receipts and export provenance, guarded execution tests, and existing prepared scoped Auth/Turnstile correction. REPLICANT: historical lifecycle registry/anchors, signer-role/request/count/ordering verification, report vocabulary and console labels. CIPHER: existing SI/SOC read-only role, scoped review and AST discovery; hosted qualification pending. Shared cross-boundary tests and evidence remain on the composition branch; branch-specific backports require their own exact-head CI before merge.

The 73 new scanner findings were checked individually against historical Git blobs: 72 are SHA256 fingerprints of synthetic public agent keys; one is a documentation directory path to public proofs. The existing verified-fixture file now contains exact finding fingerprints. No broad path/rule suppression and no raw match values were added to reports.

Automatic Supabase Production deployment remains absent/off. Publication does not modify Production database, email, keys, widgets or DNS. Local qualification remains distinct from remote CI and hosted acceptance.
