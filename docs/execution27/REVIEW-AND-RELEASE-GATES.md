# Review and release gates

Commercial candidate is stacked on PR158 qualified commit `51e33be2fd5dc0c09f2a85cfe543fc90b73cb62d`; it does not change that PR head. PR159 `2bb6027a3213ac2f20a8ed10c1391e57a89c6f89` and PR160 `d613ae4a0cfa95dbfe7332bc67c01dfb7b7717a5` remain independent. This candidate is not the website deployment package.

## Evidence classification

- Real local PostgreSQL, actual application enforcement fixture and controlled destination: 16 scenarios passed; one-effect accounting, revoked denial, timeout/UNKNOWN reconciliation, tenant isolation, duplicate events, REPLICANT correlation, billing outage, lost meter ACK, confirmed zero outcome, credits/refunds, subscription lifecycle, checkout reservations, atomic allowances, current native-agent count, uncontracted module exclusion and frozen prices.
- Pure application unit/boundary tests: 18 passed. Includes proposed catalog/economics, Stripe projection, entitlements, SDK session isolation, owner/admin access, request bounds, test-only checkout/idempotency, commercial/legacy webhook separation and existing founder admin gate and checkout-event ordering.
- Egress guard: two tests passed. External network, DNS, TLS, UDP and subprocesses remain denied; only literal loopback is permitted.
- Eight actual component render fixtures: customer/founder ? English/Spanish ? desktop/mobile. Screenshots are explicitly synthetic and are not hosted authentication proof.
- External Stripe account/checkout/portal/invoices/meter qualification: NOT_RUN. Existing sensitive Preview key cannot be read through the supported metadata API. No new key, price or product was created.
- Actual live revenue, paid pilot, provider independence, actual cost margin and hosted commercial RLS/authentication: NOT_ESTABLISHED.
- SDK and root typecheck passed before final parser patch; final application build is recorded separately. No CodeQL result is inferred from a secret scan.

The PostgreSQL receipt binds source hashes at measurement time. Later server-only webhook/summary and fixture-banner changes are covered by separate unit, boundary, browser and final build evidence. Do not claim every hash in the earlier broad source snapshot represents final source. The unchanged ledger/core SQL remains bound to that real-PG result.

## Remaining concrete commercial actions

1. Independent technical review of the final candidate and migration proposal; no reviewer has been appointed and no approval is invented.
2. Provide an authorized in-place test runner able to use the existing Preview Stripe secret, and existing approved test account/customer/monthly+annual prices/meter/portal bindings. Keep all secrets in existing custody. No key creation is requested.
3. Approve an isolated commercial staging target and additive schema application separately. Bind an approved test contract, test existing signed webhooks and actual provider lifecycle, authenticate owner/reader/foreign-tenant sessions in EN/ES desktop/mobile, and measure current native-agent gauge against authoritative state.
4. Review/activate the read-only outcome observer and durable dispatcher only after provider reconciliation is qualified. Ambiguous outcomes and ACKs must remain fail closed, never retried as financial operations.
5. Supply verified provider/infrastructure/support/payment/acquisition cost records and agreed attribution. Final rates, paid pilot terms and live billing require separate commercial approval.
6. Obtain core operational release gates and a separate Production deployment approval. Neither local tests nor commercial forecasts establish Production GO.

## Preserved core/website gates

Website: qualified PR159 six historical workflows and existing rollout/rollback package retained; independent review and separate website-only deployment approval pending. No new website defect or change was commissioned.

Core: PR158 hosted SDK qualification still requires authenticated supported owner credential revocation, exact runtime authority and separately authorized scoped runner resumption. No new scope has been activated by Execution27. The existing tenant, agent and customer key remain unchanged. Workload OIDC metadata, contained recovery evidence, founder assessment reconciliation and individually reviewed dependency PRs remain independent gates. No claim is made that these were completed by commercial tests.

Academy: private commercial metric specification published through the existing authenticated private mechanism; no runtime, lock or activation gate changes. The owner confirmed the live 29 December 12:45 Madrid delay was intentional. Preserve it; this candidate does not launch a duplicate daily run. Existing AML and historical six-track evidence remain private and distinct from commercial application fixtures.

## Approval boundary

One isolated consolidated draft review candidate only. No merge, alias promotion, Production deployment/database mutation, live charge, real funds, credential change, permission expansion or security exemption is authorized. Unknown external and human gates remain explicit blockers.
