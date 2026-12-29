# Execution 27 commercial candidate

Status: isolated review candidate, proposed pricing, no hosted migration or live billing activation.

## Packages and revenue

`config/commercial-packages.json` is the versioned source: Developer EUR99/month (10 active verified agents; 10,000 monthly governed actions), Growth EUR499 (50;100,000), Business EUR1,999 (250;1,000,000), Enterprise from EUR60,000/year with explicitly contracted capacity. Annual prices are twelve monthly payments, without an invented annual discount. Enterprise discounts, module subsets, additional agents/actions and per-meter rates are contract terms. No public pricing or existing subscriptions change.

Six module dimensions are KYA, TENENTE, TENENTE Swarm, REPLICANT, CIPHER, Treasury/AML. Proposed per-operation ranges are identity EUR0.02?0.10, additional action EUR0.001?0.01, protected transaction EUR0.05?0.25, investigation EUR0.50?2.00, AML assessment EUR0.10?0.50. Module estimates are not allocated invoice revenue. Bundled invoice revenue remains unallocated until approved invoice-line attribution exists.

## Trusted outcomes and accounting

The adapter consumes an existing signed execution bundle and server-trusted REPLICANT investigation context. It validates decision integrity, tenant, agent and the signed business idempotency key, then reconstructs destination outcome. Only one verified ALLOW plus one committed effect qualifies. Denial, zero effect, uncertainty, invalid signature and mismatched tenant do not accrue fees. The PAYMENT action cannot be disguised as a cheaper purpose.

The stable billing identifier hashes tenant, agent and signed business operation key, independent of HTTP attempt IDs. PostgreSQL uniqueness and tenant transaction locks prevent concurrency duplicates. An UNKNOWN receipt may advance only on verified reconciliation; no execution is retried by billing. Contracts and pricing snapshots freeze historical rates. Used terms and price versions are immutable. Atomic monthly counters allocate allowances once. Uncontracted modules retain their physical outcome but are excluded from fees.

The test-meter outbox commits SENDING before external I/O. Lost acknowledgements and interrupted SENDING become UNKNOWN and require provider reconciliation, never blind resend. Acknowledged meter intake is not a paid invoice. Existing signed Stripe webhook intake and event ledger remain authoritative; commercial projections additionally bind test account/customer, reject live events, preserve ordering and deduplicate linked refunds/credits. Equal-time conflicting state requires reconciliation. Invoice, credit and refund history remain separate.

Commercial feature entitlements require approved test contracts, an approved price binding and active/trialing subscriptions. They never grant operational authority, change agent policy or renew credentials. Active-agent counts mirror current native verification, runtime, credential and ownership state; absent schema/access is unavailable rather than zero.

## Interfaces and authority

Customer `/billing/commercial` and founder `/back-office/commercial` support English and `?lang=es`. Customer JSON summary uses the existing authenticated owner/admin tenant context and RLS. Founder access first requires the existing allowlist and verified admin-cookie page gate. Existing access-request intake is displayed as intake, never qualified pipeline or contracted revenue. Unknown live MRR, actual costs, CAC/LTV, conversion and churn remain unavailable. Adjustable scenario values never overwrite actual ledger metrics.

`GET /api/commercial/summary` is session-only. `POST /api/commercial/checkout` and `/portal` require exact same origin, bounded JSON, existing owner/admin session and rate limits. Default commercial flag is off; Production blocks new commercial checkout/portal. Existing test customer, account, approved price and contract bindings are required; callers cannot supply price/customer/account/rates. An unresolved checkout reservation cannot create another session.

The SDK adds a separate `CommercialSessionClient`, using browser same-origin cookies, no operational API-key scope or Authorization header. Redirect/non-JSON login responses fail closed. No SDK publication is performed.

The metering adapter is qualified against the real application fixture but is not attached to hosted operation completion, and no unattended billing dispatcher is enabled. Activation requires a separate reviewed integration transaction and provider qualification. This avoids claiming automatic billing execution that has not been installed.

## Database proposal and rollout boundaries

`supabase/proposals/20261228_commercial_outcome_billing.sql` is a review proposal, deliberately outside automatic migrations. It adds commercial tables/RLS/service-only write RPCs; it does not alter existing authentication, tenant policies or Production database settings. Qualification applied it only to an owned disposable loopback PostgreSQL cluster.

Before isolated staging: review schema and RPC privileges, establish existing test customer/account/price/meter bindings, approve only test contracts, set test-only feature flag in the authorized isolated target, and qualify actual Stripe lifecycle events. No keys or prices are created by this candidate. Back up the isolated target and record migration hash. Before any later live launch, obtain separate commercial, independent security and deployment approvals and qualified live accounting integration.

Rollback: disable the commercial test flag, revert the candidate application, stop/drain no new meter sends, preserve UNKNOWN outbox state and all immutable receipts. Do not delete accounting or rewrite pricing history. A schema rollback requires an approved export and dependency review; leaving inactive additive tables is safer than deleting records. Existing operational controls and qualified PR158/159/160 are untouched.

## External qualification status

External Stripe test API: NOT_RUN. The existing Vercel Preview STRIPE_SECRET_KEY is sensitive and supported readback exposes metadata only; no local authorized test secret exists. No secret retrieval bypass, new key or live environment access is used. Local synthetic Stripe projection tests are not external provider results. An authorized in-place runner using the existing Preview secret, plus existing test customer/price/meter bindings, is still required.

Provider references: https://docs.stripe.com/webhooks ; https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage-api ; https://docs.stripe.com/billing/subscriptions/usage-based/meters/configure . Meter acceptance is asynchronous and does not prove a finalized invoice.
