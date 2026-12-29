-- PROPOSAL ONLY. Apply to disposable qualification PostgreSQL first.
-- Does not alter existing authentication, TENENTE policies, funds or legacy plans.
begin;
create schema if not exists commercial_private;
revoke all on schema commercial_private from public;
grant usage on schema commercial_private to authenticated, service_role;

create table public.commercial_price_versions (
 version text primary key, currency text not null check(currency='EUR'),
 status text not null check(status='PROPOSED_NOT_LIVE'), catalog jsonb not null,
 created_at timestamptz not null default now(), check(catalog->>'liveChargingEnabled'='false'),
 check(catalog->>'version'=version and catalog->>'currency'=currency and catalog->>'status'=status)
);
create table public.commercial_contracts (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.trust_workspaces(id),
 pricing_version text not null references public.commercial_price_versions(version),
 environment text not null check(environment in ('test','simulation')),
 approval text not null check(approval in ('PROPOSED','APPROVED_TEST')), plan text not null,
 effective_from timestamptz not null, effective_until timestamptz, terms jsonb not null,
 created_at timestamptz not null default now(), check(effective_until is null or effective_until>effective_from),
 unique(tenant_id,environment,effective_from)
);
create table public.commercial_usage (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.trust_workspaces(id),
 operation_id text not null check(operation_id ~ '^[a-f0-9]{64}$'), agent_id text not null,
 module text not null check(module in ('KYA','TENENTE','TENENTE_SWARM','REPLICANT','CIPHER','TREASURY_AML')),
 meter text not null check(meter in ('identity_verification','governed_action','protected_transaction','enhanced_investigation','aml_assessment')),
 decision text not null check(decision in ('ALLOW','REVIEW','DENY','UNKNOWN')),
 outcome text not null check(outcome in ('SUCCEEDED','BLOCKED','UNKNOWN')),
 evidence_ref text not null, evidence_digest text not null check(evidence_digest ~ '^[a-f0-9]{64}$'),
 request_digest text not null check(request_digest ~ '^[a-f0-9]{64}$'),
 pricing_version text not null references public.commercial_price_versions(version),
 contract_id uuid references public.commercial_contracts(id),
 pricing_snapshot jsonb not null,
 eligibility text not null check(eligibility in ('ELIGIBLE','EXCLUDED','PENDING_RECONCILIATION')),
 reconciliation text not null check(reconciliation in ('VERIFIED','REQUIRED')),
 environment text not null check(environment in ('test','simulation')), occurred_at timestamptz not null,
 period_start date not null, units integer not null check(units in (0,1)),
 charge_micro_eur bigint not null default 0 check(charge_micro_eur>=0),
 billing_status text not null check(billing_status in ('PENDING','EXCLUDED','INCLUDED','ACCRUED_TEST','SIMULATED')),
 billing_reason text not null check(billing_reason in ('VERIFIED_OUTCOME','NOT_CONTRACTED','DENIED_OR_CONFIRMED_NO_EFFECT','OUTCOME_AMBIGUOUS')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,operation_id),
 check(eligibility<>'ELIGIBLE' or (decision='ALLOW' and outcome='SUCCEEDED' and units=1 and reconciliation='VERIFIED')),
 check(charge_micro_eur=0 or (eligibility='ELIGIBLE' and billing_status='ACCRUED_TEST' and environment='test'))
);
create index commercial_usage_period_idx on public.commercial_usage(tenant_id,period_start,meter);
create table public.commercial_meter_counters (
 tenant_id uuid not null,environment text not null check(environment in ('test','simulation')),period_start date not null,meter text not null,
 eligible_units bigint not null default 0 check(eligible_units>=0),primary key(tenant_id,environment,period_start,meter)
);
create table public.commercial_usage_history (
 id bigint generated always as identity primary key, usage_id uuid not null references public.commercial_usage(id),
 tenant_id uuid not null, evidence_digest text not null, observation jsonb not null,
 recorded_at timestamptz not null default now(), unique(usage_id,evidence_digest)
);
create table public.commercial_meter_outbox (
 usage_id uuid primary key references public.commercial_usage(id), tenant_id uuid not null,
 identifier text not null unique, state text not null default 'PENDING' check(state in ('PENDING','SENDING','ACKNOWLEDGED','UNKNOWN','CANCELED')),
 attempts integer not null default 0, provider_event_id text, lease_id uuid, attempted_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.commercial_stripe_customers (
 tenant_id uuid primary key references public.trust_workspaces(id), account_id text not null,
 customer_id text not null, environment text not null check(environment='test'),
 unique(account_id,customer_id)
);
create table public.commercial_stripe_events (
 account_id text not null, event_id text not null, tenant_id uuid not null,
 event_type text not null, payload_digest text not null, occurred_at timestamptz not null,
 processed_at timestamptz not null default now(), primary key(account_id,event_id)
);
create table public.commercial_subscriptions (
 tenant_id uuid not null, subscription_id text not null unique, account_id text not null,
 status text not null, price_id text, currency text not null check(currency='eur'),
 interval_unit text not null check(interval_unit in ('month','year')), amount_micro_eur bigint not null check(amount_micro_eur>=0),
 cancel_at_period_end boolean not null, provider_updated_at timestamptz not null,
 primary key(tenant_id,subscription_id)
);
create table public.commercial_invoices (
 tenant_id uuid not null, invoice_id text primary key, account_id text not null,
 status text not null, currency text not null check(currency='eur'), amount_paid_micro_eur bigint not null check(amount_paid_micro_eur>=0),
 total_micro_eur bigint not null check(total_micro_eur>=0), provider_updated_at timestamptz not null,
 evidence_ref text not null
);
create table public.commercial_credits (
 tenant_id uuid not null, adjustment_id text primary key, account_id text not null,
 invoice_id text not null references public.commercial_invoices(invoice_id), kind text not null check(kind in ('refund','credit_note')),
 amount_micro_eur bigint not null check(amount_micro_eur>0), provider_updated_at timestamptz not null,
 status text not null default 'active' check(status in ('active','void')),
 evidence_ref text not null
);
create table public.commercial_test_price_bindings (
 account_id text not null, price_id text not null, pricing_version text not null references public.commercial_price_versions(version),
 plan text not null check(plan in ('developer','growth','business','enterprise')),
 interval_unit text not null check(interval_unit in ('month','year')), amount_micro_eur bigint not null check(amount_micro_eur>0),
 enabled boolean not null default false, primary key(account_id,price_id),
 unique(account_id,pricing_version,plan,interval_unit)
);
create table public.commercial_checkout_attempts (
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.trust_workspaces(id),
 account_id text not null,price_id text not null,request_ref text not null,
 state text not null check(state in ('RESERVED','READY','UNKNOWN','CONVERTED','EXPIRED')),
 provider_session_id text unique,provider_url text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(tenant_id,request_ref)
);
create unique index commercial_one_open_checkout on public.commercial_checkout_attempts(tenant_id) where state in ('RESERVED','READY','UNKNOWN');

create function commercial_private.can_read_tenant(p_tenant uuid) returns boolean
language sql stable security invoker set search_path=pg_catalog,public as $$
 select exists(select 1 from public.trust_workspaces w where w.id=p_tenant and w.created_by=auth.uid())
 or exists(select 1 from public.workspace_members m where m.workspace_id=p_tenant and m.user_id=auth.uid() and m.role in ('owner','admin'))
$$;
revoke all on function commercial_private.can_read_tenant(uuid) from public;
grant execute on function commercial_private.can_read_tenant(uuid) to authenticated,service_role;
do $$ declare t text; begin
 foreach t in array array['commercial_price_versions','commercial_contracts','commercial_usage','commercial_usage_history','commercial_meter_counters','commercial_meter_outbox','commercial_stripe_customers','commercial_stripe_events','commercial_subscriptions','commercial_invoices','commercial_credits','commercial_test_price_bindings','commercial_checkout_attempts'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on table public.%I from anon,authenticated',t);
  execute format('grant select on table public.%I to authenticated',t);
  execute format('grant all on table public.%I to service_role',t);
  execute format('create policy commerce_service on public.%I for all to service_role using(true) with check(true)',t);
  if t='commercial_price_versions' then
   execute format('create policy commerce_read on public.%I for select to authenticated using(true)',t);
  elsif t='commercial_test_price_bindings' then
   -- Test provider configuration is server-only, not a customer's selectable price.
   execute format('revoke select on public.%I from authenticated',t);
  else
   execute format('create policy commerce_read on public.%I for select to authenticated using(commercial_private.can_read_tenant(tenant_id))',t);
  end if;
 end loop;
end $$;
grant usage,select on sequence public.commercial_usage_history_id_seq to service_role;

-- Privileged fixed server adapter only. It accepts a REPLICANT-verified usage
-- record, never an authenticated customer's claimed decision/price/completion.
create function public.record_commercial_usage_v1(p jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare u public.commercial_usage; old_u public.commercial_usage; c public.commercial_contracts;
 tenant uuid; op text; moment timestamptz; period date; contracts integer; n bigint;
 rate bigint; allowance bigint; amount bigint:=0; state text:='PENDING'; reason text; snapshot jsonb; eligible boolean; duplicate boolean:=false;
begin
 if p->>'version'<>'commercial-usage-v1' or p->>'environment' not in ('test','simulation') then raise exception 'COMMERCIAL_SCOPE_REJECTED'; end if;
 tenant:=(p->>'tenantId')::uuid; op:=p->>'operationId';moment:=(p->>'occurredAt')::timestamptz;
 period:=date_trunc('month',moment at time zone 'UTC')::date;
 -- One tenant lock also covers reconciliation that crosses a month boundary.
 perform pg_advisory_xact_lock(hashtextextended(tenant::text,0));
 select * into old_u from public.commercial_usage where tenant_id=tenant and operation_id=op for update;
 if found then
  duplicate:=true;
  if old_u.agent_id<>p->>'agentId' or old_u.request_digest<>p->>'requestDigest' or old_u.meter<>p->>'meter' or old_u.module<>p->>'module' or old_u.environment<>p->>'environment' then raise exception 'COMMERCIAL_OPERATION_CONFLICT'; end if;
  p:=jsonb_set(p,'{pricingVersion}',to_jsonb(old_u.pricing_version));
  insert into public.commercial_usage_history(usage_id,tenant_id,evidence_digest,observation) values(old_u.id,tenant,p->>'evidenceDigest',p) on conflict do nothing;
  if old_u.eligibility<>'PENDING_RECONCILIATION' or p->>'eligibility' not in ('ELIGIBLE','EXCLUDED') then
   return jsonb_build_object('id',old_u.id,'duplicate',true,'chargeMicroEur',old_u.charge_micro_eur::text,'status',old_u.billing_status,'pricingVersion',old_u.pricing_version,'billingReason',old_u.billing_reason);
  end if;
  moment:=old_u.occurred_at;period:=old_u.period_start;
 end if;
 eligible:=p->>'eligibility'='ELIGIBLE';
 if eligible and (p->>'decision'<>'ALLOW' or p->>'outcome'<>'SUCCEEDED' or p->>'reconciliation'<>'VERIFIED' or p->>'units'<>'1') then raise exception 'COMMERCIAL_VERIFIED_OUTCOME_REQUIRED'; end if;
 if old_u.id is null then
  select count(*) into contracts from public.commercial_contracts where tenant_id=tenant and environment=p->>'environment' and effective_from<=moment and (effective_until is null or effective_until>moment);
  if contracts<>1 then raise exception 'COMMERCIAL_UNAMBIGUOUS_CONTRACT_REQUIRED'; end if;
  select * into c from public.commercial_contracts where tenant_id=tenant and environment=p->>'environment' and effective_from<=moment and (effective_until is null or effective_until>moment) for share;
  snapshot:=jsonb_build_object('terms',c.terms,'approval',c.approval,'environment',c.environment,'pricingVersion',c.pricing_version);
 else
  select * into c from public.commercial_contracts where id=old_u.contract_id for share;
  if not found then raise exception 'COMMERCIAL_ORIGINAL_CONTRACT_REQUIRED';end if;
  snapshot:=old_u.pricing_snapshot;c.terms:=snapshot->'terms';c.approval:=snapshot->>'approval';c.environment:=snapshot->>'environment';c.pricing_version:=snapshot->>'pricingVersion';
 end if;
 p:=jsonb_set(p,'{pricingVersion}',to_jsonb(c.pricing_version));
 reason:=case when eligible then 'VERIFIED_OUTCOME' when p->>'eligibility'='EXCLUDED' then 'DENIED_OR_CONFIRMED_NO_EFFECT' else 'OUTCOME_AMBIGUOUS' end;
 if eligible and not coalesce(c.terms->'modules' ? (p->>'module'),false) then
  eligible:=false;p:=jsonb_set(jsonb_set(p,'{eligibility}','"EXCLUDED"'::jsonb),'{units}','0'::jsonb);reason:='NOT_CONTRACTED';
 end if;
 if eligible then
  rate:=(c.terms->'ratesMicroEur'->>(p->>'meter'))::bigint;
  allowance:=coalesce((c.terms->'allowances'->>(p->>'meter'))::bigint,0);
  if rate is null or rate<0 or allowance<0 then raise exception 'COMMERCIAL_RATE_REQUIRED'; end if;
  insert into public.commercial_meter_counters(tenant_id,environment,period_start,meter) values(tenant,p->>'environment',period,p->>'meter') on conflict do nothing;
  select eligible_units into n from public.commercial_meter_counters where tenant_id=tenant and environment=p->>'environment' and period_start=period and meter=p->>'meter' for update;
  state:=case when c.approval='APPROVED_TEST' and c.environment='test' then 'INCLUDED' else 'SIMULATED' end;
  if n>=allowance and c.approval='APPROVED_TEST' and c.environment='test' then amount:=rate;state:='ACCRUED_TEST';end if;
 elsif p->>'eligibility'='EXCLUDED' then state:='EXCLUDED';end if;
 if old_u.id is null then
  insert into public.commercial_usage(tenant_id,operation_id,agent_id,module,meter,decision,outcome,evidence_ref,evidence_digest,request_digest,pricing_version,contract_id,pricing_snapshot,eligibility,reconciliation,environment,occurred_at,period_start,units,charge_micro_eur,billing_status,billing_reason)
  values(tenant,op,p->>'agentId',p->>'module',p->>'meter',p->>'decision',p->>'outcome',p->>'evidenceRef',p->>'evidenceDigest',p->>'requestDigest',p->>'pricingVersion',c.id,snapshot,p->>'eligibility',p->>'reconciliation',p->>'environment',moment,period,(p->>'units')::integer,amount,state,reason) returning * into u;
 else
  update public.commercial_usage set decision=p->>'decision',outcome=p->>'outcome',evidence_ref=p->>'evidenceRef',evidence_digest=p->>'evidenceDigest',eligibility=p->>'eligibility',reconciliation=p->>'reconciliation',units=(p->>'units')::integer,charge_micro_eur=amount,billing_status=state,billing_reason=reason,updated_at=now() where id=old_u.id returning * into u;
 end if;
 insert into public.commercial_usage_history(usage_id,tenant_id,evidence_digest,observation) values(u.id,tenant,p->>'evidenceDigest',p) on conflict do nothing;
 if eligible then update public.commercial_meter_counters set eligible_units=eligible_units+1 where tenant_id=tenant and environment=p->>'environment' and period_start=period and meter=p->>'meter';end if;
 if amount>0 then insert into public.commercial_meter_outbox(usage_id,tenant_id,identifier) values(u.id,tenant,'cs-'||replace(u.id::text,'-','')) on conflict do nothing;end if;
 return jsonb_build_object('id',u.id,'duplicate',duplicate,'chargeMicroEur',amount::text,'status',state,'pricingVersion',u.pricing_version,'billingReason',reason);
end $$;
revoke all on function public.record_commercial_usage_v1(jsonb) from public,anon,authenticated;
grant execute on function public.record_commercial_usage_v1(jsonb) to service_role;

create function public.apply_commercial_stripe_event_v1(p jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare tenant uuid; prior public.commercial_stripe_events; moment timestamptz; existing_invoice public.commercial_invoices;
begin
 if p->>'environment'<>'test' or p->>'currency'<>'eur' then raise exception 'COMMERCIAL_STRIPE_TEST_EUR_REQUIRED';end if;
 select tenant_id into tenant from public.commercial_stripe_customers where account_id=p->>'accountId' and customer_id=p->>'customerId' and environment='test';
 if tenant is null then return jsonb_build_object('handled',false,'status','CUSTOMER_NOT_COMMERCIALLY_BOUND');end if;
 perform pg_advisory_xact_lock(hashtextextended(tenant::text,0));
 select * into prior from public.commercial_stripe_events where account_id=p->>'accountId' and event_id=p->>'eventId';
 if found then
  if prior.payload_digest<>p->>'payloadDigest' then raise exception 'COMMERCIAL_STRIPE_EVENT_CONFLICT';end if;
  return jsonb_build_object('handled',true,'duplicate',true,'status','PRESERVED');
 end if;
 moment:=(p->>'occurredAt')::timestamptz;
 if p->>'kind'='subscription' then
  if p->>'interval' not in ('month','year') or p->>'status' not in ('active','trialing','past_due','unpaid','canceled','incomplete','incomplete_expired','paused') or (p->>'amountMicroEur')::bigint<0 then raise exception 'COMMERCIAL_SUBSCRIPTION_INVALID';end if;
  if exists(select 1 from public.commercial_subscriptions where subscription_id=p->>'objectId' and tenant_id<>tenant) then raise exception 'COMMERCIAL_STRIPE_TENANT_CONFLICT';end if;
  if exists(select 1 from public.commercial_subscriptions where subscription_id=p->>'objectId' and provider_updated_at=moment and (status<>p->>'status' or price_id is distinct from p->>'priceId' or interval_unit<>p->>'interval' or amount_micro_eur<>(p->>'amountMicroEur')::bigint or cancel_at_period_end<>(p->>'cancelAtPeriodEnd')::boolean)) then raise exception 'COMMERCIAL_STRIPE_ORDER_RECONCILIATION_REQUIRED';end if;
  insert into public.commercial_subscriptions(tenant_id,subscription_id,account_id,status,price_id,currency,interval_unit,amount_micro_eur,cancel_at_period_end,provider_updated_at)
  values(tenant,p->>'objectId',p->>'accountId',p->>'status',p->>'priceId','eur',p->>'interval',(p->>'amountMicroEur')::bigint,(p->>'cancelAtPeriodEnd')::boolean,moment)
  on conflict(subscription_id) do update set status=excluded.status,price_id=excluded.price_id,interval_unit=excluded.interval_unit,amount_micro_eur=excluded.amount_micro_eur,cancel_at_period_end=excluded.cancel_at_period_end,provider_updated_at=excluded.provider_updated_at where commercial_subscriptions.provider_updated_at<excluded.provider_updated_at;
  update public.commercial_checkout_attempts set state='CONVERTED',updated_at=now() where tenant_id=tenant and id::text=p->>'checkoutAttemptId' and state in ('RESERVED','READY','UNKNOWN');
 elsif p->>'kind'='invoice' then
  if p->>'status' not in ('draft','open','paid','uncollectible','void') then raise exception 'COMMERCIAL_INVOICE_INVALID';end if;
  if exists(select 1 from public.commercial_invoices where invoice_id=p->>'objectId' and tenant_id<>tenant) then raise exception 'COMMERCIAL_STRIPE_TENANT_CONFLICT';end if;
  if exists(select 1 from public.commercial_invoices where invoice_id=p->>'objectId' and provider_updated_at=moment and(status<>p->>'status' or amount_paid_micro_eur<>(p->>'paidMicroEur')::bigint or total_micro_eur<>(p->>'totalMicroEur')::bigint)) then raise exception 'COMMERCIAL_STRIPE_ORDER_RECONCILIATION_REQUIRED';end if;
  insert into public.commercial_invoices(tenant_id,invoice_id,account_id,status,currency,amount_paid_micro_eur,total_micro_eur,provider_updated_at,evidence_ref)
  values(tenant,p->>'objectId',p->>'accountId',p->>'status','eur',(p->>'paidMicroEur')::bigint,(p->>'totalMicroEur')::bigint,moment,'stripe:'||(p->>'eventId'))
  on conflict(invoice_id) do update set status=excluded.status,amount_paid_micro_eur=excluded.amount_paid_micro_eur,total_micro_eur=excluded.total_micro_eur,provider_updated_at=excluded.provider_updated_at,evidence_ref=excluded.evidence_ref where commercial_invoices.provider_updated_at<excluded.provider_updated_at;
 elsif p->>'kind'='credit' then
  select * into existing_invoice from public.commercial_invoices where invoice_id=p->>'invoiceId' and tenant_id=tenant and account_id=p->>'accountId';
  if not found or p->>'adjustmentKind' not in ('refund','credit_note') or (p->>'amountMicroEur')::bigint<=0 then raise exception 'COMMERCIAL_CREDIT_BINDING_REQUIRED';end if;
  if exists(select 1 from public.commercial_credits where adjustment_id=p->>'objectId' and (tenant_id<>tenant or invoice_id<>p->>'invoiceId' or amount_micro_eur<>(p->>'amountMicroEur')::bigint)) then raise exception 'COMMERCIAL_CREDIT_CONFLICT';end if;
  if not exists(select 1 from public.commercial_credits where adjustment_id=p->>'objectId') and (coalesce((select sum(amount_micro_eur) from public.commercial_credits where invoice_id=existing_invoice.invoice_id and status='active'),0)+(p->>'amountMicroEur')::bigint)>existing_invoice.total_micro_eur then raise exception 'COMMERCIAL_CREDIT_EXCEEDS_INVOICE_RECONCILE';end if;
  insert into public.commercial_credits(tenant_id,adjustment_id,account_id,invoice_id,kind,amount_micro_eur,provider_updated_at,evidence_ref)
  values(tenant,p->>'objectId',p->>'accountId',p->>'invoiceId',p->>'adjustmentKind',(p->>'amountMicroEur')::bigint,moment,'stripe:'||(p->>'eventId')) on conflict(adjustment_id) do nothing;
 elsif p->>'kind'='void_credit' then
  if not exists(select 1 from public.commercial_credits where adjustment_id=p->>'objectId' and tenant_id=tenant and invoice_id=p->>'invoiceId' and account_id=p->>'accountId' and kind='credit_note') then raise exception 'COMMERCIAL_CREDIT_VOID_BINDING_REQUIRED';end if;
  if exists(select 1 from public.commercial_credits where adjustment_id=p->>'objectId' and provider_updated_at=moment and status<>'void') then raise exception 'COMMERCIAL_STRIPE_ORDER_RECONCILIATION_REQUIRED';end if;
  update public.commercial_credits set status='void',provider_updated_at=moment,evidence_ref='stripe:'||(p->>'eventId') where adjustment_id=p->>'objectId' and tenant_id=tenant and provider_updated_at<moment;
 else raise exception 'COMMERCIAL_STRIPE_EVENT_NOT_SUPPORTED';end if;
 insert into public.commercial_stripe_events(account_id,event_id,tenant_id,event_type,payload_digest,occurred_at) values(p->>'accountId',p->>'eventId',tenant,p->>'eventType',p->>'payloadDigest',moment);
 return jsonb_build_object('handled',true,'duplicate',false,'status','APPLIED_TEST_PROJECTION');
end $$;
revoke all on function public.apply_commercial_stripe_event_v1(jsonb) from public,anon,authenticated;
grant execute on function public.apply_commercial_stripe_event_v1(jsonb) to service_role;

create function public.reserve_commercial_checkout_v1(p_tenant uuid,p_request text,p_plan text,p_interval text) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare c public.commercial_contracts;b public.commercial_test_price_bindings;customer public.commercial_stripe_customers;a public.commercial_checkout_attempts;
begin
 if p_request !~ '^[A-Za-z0-9_:/.-]{1,120}$' or p_interval not in ('month','year') then raise exception 'COMMERCIAL_CHECKOUT_INPUT_INVALID';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant::text,0));
 if exists(select 1 from public.commercial_subscriptions where tenant_id=p_tenant and status in ('active','trialing','past_due','incomplete','unpaid','paused')) then raise exception 'COMMERCIAL_EXISTING_SUBSCRIPTION_USE_PORTAL';end if;
 select * into customer from public.commercial_stripe_customers where tenant_id=p_tenant and environment='test';
 if not found then raise exception 'COMMERCIAL_EXISTING_TEST_CUSTOMER_REQUIRED';end if;
 select * into c from public.commercial_contracts where tenant_id=p_tenant and plan=p_plan and environment='test' and approval='APPROVED_TEST' and effective_from<=now() and (effective_until is null or effective_until>now()) order by effective_from desc limit 1;
 if not found then raise exception 'COMMERCIAL_APPROVED_TEST_CONTRACT_REQUIRED';end if;
 select * into b from public.commercial_test_price_bindings where account_id=customer.account_id and pricing_version=c.pricing_version and plan=p_plan and interval_unit=p_interval and enabled=true;
 if not found then raise exception 'COMMERCIAL_EXISTING_TEST_PRICE_BINDING_REQUIRED';end if;
 if c.terms->>'interval' is distinct from p_interval or coalesce(c.terms->>'baseMicroEur','') !~ '^[0-9]{1,18}$' or coalesce(c.terms->>'discountBps','') !~ '^[0-9]{1,5}$' then raise exception 'COMMERCIAL_CONTRACT_INTERVAL_AND_AMOUNT_REQUIRED';end if;
 if (c.terms->>'discountBps')::integer>10000 or b.amount_micro_eur<>trunc((c.terms->>'baseMicroEur')::numeric*(10000-(c.terms->>'discountBps')::integer)/10000)::bigint then raise exception 'COMMERCIAL_CONTRACT_PRICE_MISMATCH';end if;
 select * into a from public.commercial_checkout_attempts where tenant_id=p_tenant and (state in ('RESERVED','READY','UNKNOWN') or request_ref=p_request) order by created_at limit 1 for update;
 if found then
  if a.account_id<>b.account_id or a.price_id<>b.price_id then raise exception 'COMMERCIAL_OPEN_CHECKOUT_PLAN_CONFLICT';end if;
  return jsonb_build_object('id',a.id,'duplicate',true,'state',a.state,'url',a.provider_url,'sessionId',a.provider_session_id);
 end if;
 insert into public.commercial_checkout_attempts(tenant_id,account_id,price_id,request_ref,state) values(p_tenant,b.account_id,b.price_id,p_request,'RESERVED') returning * into a;
 return jsonb_build_object('id',a.id,'duplicate',false,'state',a.state,'customerId',customer.customer_id,'accountId',b.account_id,'priceId',b.price_id,'amountMicroEur',b.amount_micro_eur::text,'interval',p_interval);
end $$;
revoke all on function public.reserve_commercial_checkout_v1(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.reserve_commercial_checkout_v1(uuid,text,text,text) to service_role;

create function public.commercial_active_agents_v1(p_tenant uuid) returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare n bigint;
begin
 if current_user<>'service_role' and(p_tenant is null or not commercial_private.can_read_tenant(p_tenant)) then raise exception 'COMMERCIAL_TENANT_ACCESS_DENIED' using errcode='42501';end if;
 begin
  select count(distinct(e.enterprise_id,e.entity_id)) into n from public.operational_entities e
  join lateral(select * from public.operational_entity_native_verifications v where v.enterprise_id=e.enterprise_id and v.operational_entity_id=e.entity_id order by v.verified_at desc limit 1)v on true
  join public.operational_entity_native_credentials c on c.enterprise_id=e.enterprise_id and c.operational_entity_id=e.entity_id and c.credential_id=v.credential_id
  join public.native_entity_identity_evidence i on i.enterprise_id=e.enterprise_id and i.operational_entity_id=e.entity_id and i.verification_id=v.verification_id
  join lateral(select * from public.operational_entity_owner_bindings o where o.enterprise_id=e.enterprise_id and o.operational_entity_id=e.entity_id order by o.effective_from desc limit 1)o on true
  where(p_tenant is null or e.enterprise_id=p_tenant) and e.entity_type='ai_agent' and e.lifecycle_state='active'
   and v.status='VERIFIED' and v.expires_at>now() and v.runtime_binding='RUNTIME_MATCH' and c.state='ACTIVE' and c.revoked_at is null and c.valid_from<=now() and(c.expires_at is null or c.expires_at>now())
   and i.revoked_at is null and i.expires_at>now() and o.state='CONFIRMED' and o.effective_from<=now() and(o.effective_to is null or o.effective_to>now());
 exception when undefined_table or undefined_column or insufficient_privilege then
  return jsonb_build_object('status','UNAVAILABLE','count',null,'basis','CURRENT_CANONICAL_KYA_STATE_REQUIRED');
 end;
 return jsonb_build_object('status','AVAILABLE','count',n,'basis','CURRENT_CANONICAL_KYA_STATE_JOIN','observedAt',now());
end $$;
revoke all on function public.commercial_active_agents_v1(uuid) from public,anon;
grant execute on function public.commercial_active_agents_v1(uuid) to authenticated,service_role;

create function public.commercial_summary_v1(p_tenant uuid) returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare v jsonb;agents jsonb;period date:=date_trunc('month',now() at time zone 'UTC')::date;
begin
 if current_user<>'service_role' and (p_tenant is null or not commercial_private.can_read_tenant(p_tenant)) then raise exception 'COMMERCIAL_TENANT_ACCESS_DENIED' using errcode='42501';end if;
 agents:=public.commercial_active_agents_v1(p_tenant);
 select jsonb_build_object(
  'availability','AVAILABLE','environment','TEST_LEDGER_NOT_LIVE_REVENUE','periodStart',period,
  'liveRevenue',jsonb_build_object('status','NO_AUTHENTICATED_LIVE_INVOICE_SOURCE','mrrMicroEur',null,'arrMicroEur',null),
  'testRecurringMicroEur',coalesce((select sum(case when interval_unit='year' then amount_micro_eur/12 else amount_micro_eur end) from public.commercial_subscriptions where (p_tenant is null or tenant_id=p_tenant) and status in ('active','trialing')),0)::text,
  'testPaidInvoicesMicroEur',coalesce((select sum(amount_paid_micro_eur) from public.commercial_invoices where (p_tenant is null or tenant_id=p_tenant) and status='paid'),0)::text,
  'testCreditsMicroEur',coalesce((select sum(amount_micro_eur) from public.commercial_credits where (p_tenant is null or tenant_id=p_tenant) and status='active'),0)::text,
  'activeAgents',(agents->>'count')::bigint,
  'activeAgentSource',agents,
  'verifiedAgentsObserved',coalesce((select count(distinct agent_id) from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period and outcome='SUCCEEDED'),0),
  'operations',coalesce((select count(*) from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period),0),
  'protectedOutcomes',coalesce((select count(*) from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period and outcome='SUCCEEDED'),0),
  'excluded',coalesce((select count(*) from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period and eligibility='EXCLUDED'),0),
  'ambiguous',coalesce((select count(*) from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period and eligibility='PENDING_RECONCILIATION'),0),
  'testAccruedMicroEur',coalesce((select sum(charge_micro_eur) from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period),0)::text,
  'moduleUsage',coalesce((select jsonb_agg(x) from(select module,count(*) as operations,count(*) filter(where outcome='SUCCEEDED') as protected_outcomes,sum(charge_micro_eur)::text as estimated_test_fees_micro_eur from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period group by module)x),'[]'::jsonb),
  'meterUsage',coalesce((select jsonb_agg(x) from(select meter,coalesce(sum(units) filter(where eligibility='ELIGIBLE'),0) as eligible_units from public.commercial_usage where (p_tenant is null or tenant_id=p_tenant) and period_start=period group by meter)x),'[]'::jsonb),
  'customers',coalesce((select jsonb_agg(x) from(select tenant_id,count(*) as subscriptions,sum(case when status in ('active','trialing') then case when interval_unit='year' then amount_micro_eur/12 else amount_micro_eur end else 0 end)::text as fixed_test_mrr_micro_eur from public.commercial_subscriptions where p_tenant is null or tenant_id=p_tenant group by tenant_id limit 100)x),'[]'::jsonb),
  'subscriptionHistory',coalesce((select jsonb_agg(x) from(select subscription_id,status,price_id,interval_unit,amount_micro_eur::text,cancel_at_period_end from public.commercial_subscriptions where p_tenant is null or tenant_id=p_tenant order by provider_updated_at desc limit 20)x),'[]'::jsonb),
  'invoices',coalesce((select jsonb_agg(x) from(select invoice_id,status,total_micro_eur::text,amount_paid_micro_eur::text,evidence_ref from public.commercial_invoices where p_tenant is null or tenant_id=p_tenant order by provider_updated_at desc limit 20)x),'[]'::jsonb),
  'adjustments',coalesce((select jsonb_agg(x) from(select adjustment_id,invoice_id,kind,status,amount_micro_eur::text,evidence_ref from public.commercial_credits where p_tenant is null or tenant_id=p_tenant order by provider_updated_at desc limit 20)x),'[]'::jsonb),
  'evidence',coalesce((select jsonb_agg(x) from(select id,operation_id,module,outcome,eligibility,evidence_ref,evidence_digest,charge_micro_eur::text from public.commercial_usage where p_tenant is null or tenant_id=p_tenant order by occurred_at desc limit 20)x),'[]'::jsonb),
  'contract',case when p_tenant is null then null else(select jsonb_build_object('plan',plan,'approval',approval,'pricingVersion',pricing_version,'terms',terms,'environment',environment) from public.commercial_contracts where tenant_id=p_tenant and effective_from<=now() and(effective_until is null or effective_until>now()) order by effective_from desc limit 1)end,
  'actualCostData','NOT_CONNECTED','providerIndependence','NOT_ESTABLISHED','modulePaidRevenue','UNALLOCATED_NO_APPROVED_INVOICE_LINE_BINDINGS',
  'cac',null,'ltv',null,'conversion',null,'expansion',null,'churn',null,'enterprisePipeline',null,
  'commercialAuthority','DOES_NOT_GRANT_TENENTE_AUTHORITY') into v;
 return v;
end $$;
revoke all on function public.commercial_summary_v1(uuid) from public,anon;
grant execute on function public.commercial_summary_v1(uuid) to authenticated,service_role;

create function commercial_private.freeze_price_version() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if tg_op='UPDATE' and new is not distinct from old then return new;end if;
 raise exception 'COMMERCIAL_PRICE_VERSION_IMMUTABLE_APPEND_NEW_VERSION';
end $$;
create trigger commercial_price_version_immutable before update or delete on public.commercial_price_versions for each row execute function commercial_private.freeze_price_version();
create function commercial_private.freeze_used_contract() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if exists(select 1 from public.commercial_usage where contract_id=old.id) then
  if tg_op='DELETE' then raise exception 'COMMERCIAL_USED_CONTRACT_IMMUTABLE';end if;
  if to_jsonb(new)-'effective_until' is distinct from to_jsonb(old)-'effective_until' then raise exception 'COMMERCIAL_USED_CONTRACT_IMMUTABLE';end if;
  if new.effective_until is distinct from old.effective_until and(new.effective_until is null or new.effective_until<now() or exists(select 1 from public.commercial_usage where contract_id=old.id and occurred_at>=new.effective_until)) then raise exception 'COMMERCIAL_RETROACTIVE_CONTRACT_CHANGE_REJECTED';end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger commercial_used_contract_immutable before update or delete on public.commercial_contracts for each row execute function commercial_private.freeze_used_contract();
revoke all on function commercial_private.freeze_price_version(),commercial_private.freeze_used_contract() from public,anon,authenticated;
grant execute on function commercial_private.freeze_price_version(),commercial_private.freeze_used_contract() to service_role;
commit;
