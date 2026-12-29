# Execution 27 commercial baseline

Base: qualified local PR158 candidate `51e33be2fd5dc0c09f2a85cfe543fc90b73cb62d`. This isolated commercial branch is stacked on that candidate because main predates its security repairs. No release PR head, website deployment, credential or operational policy is changed. Hosted/Production acceptance remains a separate gate.

| Capability | Existing implementation evidence | Baseline assessment |
|---|---|---|
| Checkout | `app/api/stripe/create-checkout-session/route.ts` | Implemented subscription Checkout for one configured monthly Professional price, authenticated user metadata and existing customer reuse. No request idempotency key; annual/multi-module commercial packages absent. |
| Stripe boundary | `lib/billing/stripe.ts:createStripeClient` | Existing test-key-only guard; live mode is rejected. Preserve it. No provider test success is inferred from source inspection. |
| Customer portal | `app/api/stripe/customer-portal/route.ts` | Authenticated existing-customer portal sessions; configuration-dependent, no hosted proof yet. |
| Webhooks | `app/api/stripe/webhook/route.ts`, `lib/webhooks/event-ledger.ts` | Raw-body signature verification, size/rate limits, persistent provider/event deduplication and failed-event retry. Subscription/payment handlers exist. Modern invoice parent fields, commercial tenant binding, ordered commercial entitlement projection, usage reconciliation and credit/refund accounting need qualification. |
| Subscription storage | `supabase/migrations/202606050002_billing_subscriptions_usage_limits.sql` | User-scoped customers/subscriptions/limits with RLS; not a canonical tenant-scoped outcome usage ledger. |
| Plans | `lib/billing/plans.ts`, `types/billing.ts` | Legacy Free/Starter/Professional/Premium/Enterprise plans, workflow/passport limits and feature flags. Proposed Developer/Growth/Business packages must be a versioned inactive configuration; do not silently replace live offers. |
| Allowance checks | `lib/billing/checkUsageLimit.ts`, `tests/billing-usage-unavailable.test.mjs` | Existing passport/evidence limits fail closed on missing usage. Reuse existing protections; no billing failure can grant operational authority. |
| Public pricing | `app/pricing`, `app/es/pricing`, `components/pricing-card.tsx` | Existing bilingual marketing surface. Preserve approved graphics and prices until commercial publication approval. |
| Customer account | `app/billing/page.tsx`, `lib/billing/getUserPlan.ts` | Current plan/status/period/portal view; no commercial module consumption, reconciled estimated charges or tenant outcome billing view. |
| Back Office | `app/back-office/page.tsx`, `lib/auth/isAdmin.ts` | Existing allowlisted, verified-admin-cookie gate and billing table overview. Reuse this boundary for commercial intelligence; no new admin authority. |
| Enterprise/tenant context | `lib/trust-transaction/server.ts:resolveSessionTenant`, public API authentication | Existing authenticated tenant resolution and role/scoped API boundaries. A client-supplied tenant or price is not authority. |
| KYA and agent registration | Existing operational entity/native verification and public API/SDK | Existing identity controls; commercial active-agent and verified-operation metering is not established by legacy passport counters. |
| TENENTE/Swarm/Treasury | Existing native enforcement, delegated authority and Treasury fixtures | Actual local PostgreSQL/controlled destination integration available. New billing must observe authenticated outcomes and must never become an authority bypass. |
| REPLICANT/CIPHER | `lib/replicant/engine.ts`, trusted receipt verification policy | Read-only decision/outcome reconstruction with trusted signature keys and signed destination observations. Reuse it for billable-outcome verification. No cryptanalytic research is part of this commercial candidate. |
| AML | Separate existing integration/qualification workstream | Preserve existing evidence and limits. Academy synthetic fixtures are not provider AML qualification and are not copied into this repository. |
| Revenue/margins | No reconciled commercial revenue ledger found in these paths | MRR/ARR, per-module revenue, credits, cost attribution, CAC/LTV and projections need explicit actual-versus-assumption semantics. Missing data must remain unavailable, not fabricated zero revenue or savings. |

Initial external Stripe test-mode execution: **NOT RUN**. Local mocks, real PostgreSQL integration and actual provider test calls will be reported separately. New commercial configuration is proposed and cannot authorize live prices, charges, financial transactions or Production migration.

Academy research and internal evidence remain in its private repository. Execution 26 gates, PR158/159/160 and website-only deployment approval are preserved independently.
