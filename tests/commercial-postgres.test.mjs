import assert from 'node:assert/strict';
import test,{after} from 'node:test';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {agentEvaluation} from './fixtures/agent-evaluation.mjs';
import {catalog} from '../lib/commercial/catalog.ts';
import {verifyUsage,meterOutcome} from '../lib/commercial/usage.ts';
import {PostgresUsageStore,dispatchTestMeter} from '../lib/commercial/postgres.ts';
import {projectStripeTestEvent} from '../lib/commercial/stripe-projection.ts';
const observations=[];
after(async()=>{await mkdir('artifacts/execution27',{recursive:true});await writeFile('artifacts/execution27/commercial-postgres.json',JSON.stringify({scope:'LOCAL_REAL_POSTGRESQL_CONTROLLED_DESTINATION_AND_SYNTHETIC_STRIPE_EVENTS',stripeExternalTestApi:'NOT_RUN_BY_THIS_SUITE',realMoneyMoved:false,productionChanged:false,scenarios:observations},null,2));});
async function setup(t){
 assert.equal(process.env.TENENTE_LOCAL_PG_PORT,'55473','ISOLATED_REAL_POSTGRESQL_REQUIRED');
 const h=await agentEvaluation(t),db=h.observer,owner=randomUUID(),foreign=randomUUID();
 await db.query(`create schema if not exists auth;
  create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  create table if not exists public.trust_workspaces(id uuid primary key,created_by uuid not null,name text);
  alter table public.trust_workspaces add column if not exists created_by uuid;
  alter table public.trust_workspaces add column if not exists name text;
  create table if not exists public.workspace_members(workspace_id uuid,user_id uuid,role text);
  grant usage on schema auth to authenticated,service_role;
  grant execute on function auth.uid() to authenticated,service_role;
  grant select on public.trust_workspaces,public.workspace_members to authenticated,service_role;`);
 await db.query('insert into public.trust_workspaces(id,created_by,name) values($1,$2,$3)',[h.tenant,owner,'synthetic-commercial-workspace']);
 await db.query(await readFile(new URL('../supabase/proposals/20261228_commercial_outcome_billing.sql',import.meta.url),'utf8'));
 const c=catalog();await db.query('insert into public.commercial_price_versions(version,currency,status,catalog) values($1,$2,$3,$4)',[c.version,c.currency,c.status,c]);
 await db.query(`insert into public.commercial_contracts(tenant_id,pricing_version,environment,approval,plan,effective_from,terms)
  values($1,$2,'test','APPROVED_TEST','business','2026-01-01T00:00:00Z',$3)`,[h.tenant,c.version,{modules:c.modules,ratesMicroEur:{identity_verification:20000,governed_action:1000,protected_transaction:50000,enhanced_investigation:500000,aml_assessment:100000},allowances:{governed_action:1000000,protected_transaction:0}}]);
 await db.query("insert into public.commercial_stripe_customers(tenant_id,account_id,customer_id,environment) values($1,'acct_qualification','cus_qualification','test')",[h.tenant]);
 const store=new PostgresUsageStore(h.sql.db);
 const counts=async()=> (await db.query(`select (select count(*)::int from public.commercial_usage) as usage,
 (select count(*)::int from public.commercial_meter_outbox) as outbox,(select coalesce(sum(charge_micro_eur),0)::text from public.commercial_usage) as accrued`)).rows[0];
 return {...h,store,db,owner,foreign,counts};
}
function scenario(name,run){test(name,async t=>{const record={name,status:'FAIL'};observations.push(record);try{const result=await run(await setup(t));Object.assign(record,result??{},{status:'PASS'});}catch(e){record.error=String(e.code??e.message);throw e;}});}

scenario('one authorised destination effect, concurrent usage retries and one test accrual',async h=>{
 const run=await h.decide();assert.equal((await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed)).decision,'ALLOW');
 const proof=await h.reconstruct(run),usage=verifyUsage(proof.bundle,h.context).usage;
 assert.equal(usage.eligibility,'ELIGIBLE');const results=await Promise.all(Array.from({length:12},()=>h.store.record(usage)));
 assert.equal(results.filter(r=>!r.duplicate).length,1);assert.deepEqual(await h.counts(),{usage:1,outbox:1,accrued:'50000'});assert.equal((await h.effects(run.payment)).length,1);
 return {effects:1,ledgerRows:1,testAccrualMicroEur:'50000',attempts:12};
});
scenario('revoked authority cannot execute or earn outcome fees',async h=>{
 const run=await h.decide();await h.revoke();assert.equal((await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed)).decision,'DENY');
 const proof=await h.reconstruct(run),v=verifyUsage(proof.bundle,h.context);assert.notEqual(v.usage.eligibility,'ELIGIBLE');await h.store.record(v.usage);
 assert.equal((await h.effects(run.payment)).length,0);assert.equal((await h.counts()).accrued,'0');assert.equal((await h.counts()).outbox,0);
 return {effects:0,testAccrualMicroEur:'0'};
});
scenario('lost acknowledgement and UNKNOWN observation reconcile to one operation and one accrual',async h=>{
 const run=await h.decide(),dispatch=await h.dispatch(run,{lose:true});let failure;
 await assert.rejects(dispatch.pending,e=>{failure={message:e.message,cause:e.cause?.message};return true;});
 let timer;try{await Promise.race([dispatch.committed.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('COMMITTED_EFFECT_NOT_OBSERVED:'+JSON.stringify(failure))),10000);})]);}finally{clearTimeout(timer);}
 const missing=await h.reconstruct(run,{missing:true}),pending=verifyUsage(missing.bundle,h.context).usage;assert.equal(pending.eligibility,'PENDING_RECONCILIATION');await h.store.record(pending);assert.equal((await h.counts()).accrued,'0');
 const proof=await h.reconstruct(run),complete=verifyUsage(proof.bundle,h.context).usage;assert.equal(complete.operationId,pending.operationId);
 await Promise.all(Array.from({length:8},()=>h.store.record(complete)));assert.deepEqual(await h.counts(),{usage:1,outbox:1,accrued:'50000'});assert.equal((await h.effects(run.payment)).length,1);
 return {effects:1,reconciliation:'VERIFIED',testAccrualMicroEur:'50000'};
});
scenario('cross-tenant reconstruction, billing reads and direct client metering are rejected',async h=>{
 const run=await h.decide();await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed);const proof=await h.reconstruct(run);await h.store.record(verifyUsage(proof.bundle,h.context).usage);
 assert.throws(()=>verifyUsage(proof.bundle,{...h.context,tenantId:randomUUID()}));
 await h.db.query('begin');try{
  await h.db.query("select set_config('request.jwt.claim.sub',$1,true)",[h.foreign]);await h.db.query('set local role authenticated');assert.equal((await h.db.query('select * from public.commercial_usage')).rows.length,0);
  await assert.rejects(h.db.query('select public.record_commercial_usage_v1($1::jsonb)',['{}']),e=>e.code==='42501');
 }finally{await h.db.query('rollback');}
 await h.db.query('begin');try{await h.db.query("select set_config('request.jwt.claim.sub',$1,true)",[h.owner]);await h.db.query('set local role authenticated');assert.equal((await h.db.query('select * from public.commercial_usage')).rows.length,1);}finally{await h.db.query('rollback');}
 return {foreignRows:0,ownerRows:1,directClientWrite:'DENIED'};
});
function subEvent(id,status='active',created=1800000000){return {id,type:'customer.subscription.updated',created,livemode:false,data:{object:{id:'sub_qualification',customer:'cus_qualification',status,cancel_at_period_end:false,items:{data:[{quantity:1,price:{id:'price_qualification',livemode:false,currency:'eur',unit_amount:199900,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}}}]}}}};}
scenario('duplicate Stripe events cannot duplicate subscription changes; older state cannot restore cancellation',async h=>{
 const active=projectStripeTestEvent(subEvent('evt_active'), 'acct_qualification');
 const apply=async p=>(await h.db.query('select public.apply_commercial_stripe_event_v1($1::jsonb) as receipt',[p])).rows[0].receipt;
 assert.equal((await apply(active)).duplicate,false);assert.equal((await apply(active)).duplicate,true);
 await apply(projectStripeTestEvent(subEvent('evt_cancel','canceled',1800000100),'acct_qualification'));
 await apply(projectStripeTestEvent(subEvent('evt_old','active',1799999999),'acct_qualification'));
 assert.equal((await h.db.query('select count(*)::int as n from public.commercial_subscriptions')).rows[0].n,1);assert.equal((await h.db.query('select status from public.commercial_subscriptions')).rows[0].status,'canceled');
 return {subscriptionRows:1,status:'canceled',duplicate:'NO_EXTRA_PROJECTION'};
});
scenario('REPLICANT binds decision, destination and usage; tampered evidence never reaches billing',async h=>{
 const run=await h.decide();await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed);const proof=await h.reconstruct(run),verified=verifyUsage(proof.bundle,h.context);
 const recorded=await h.store.record(verified.usage);assert.equal(verified.usage.evidenceDigest,proof.report.reportDigest);assert.equal(verified.report.execution.requestDigest,run.digest);
 const bad=await h.reconstruct(run,{tamper:true});assert.throws(()=>verifyUsage(bad.bundle,h.context),/COMMERCIAL_EVIDENCE_NOT_AUTHENTICATED/);assert.equal((await h.counts()).usage,1);
 return {usageId:recorded.id,replicantDigest:proof.report.reportDigest,effects:1,tamper:'REJECTED'};
});
scenario('billing outage does not bypass TENENTE and later metering never repeats execution',async h=>{
 const run=await h.decide();await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed);const proof=await h.reconstruct(run);
 const outage=await meterOutcome(proof.bundle,h.context,{record:async()=>{throw Error('SYNTHETIC_BILLING_OUTAGE');}});assert.equal(outage.status,'BILLING_PENDING_RECONCILIATION');assert.equal(outage.executionRetried,false);
 await h.revoke();const denied=await h.decide(h.payment({requestId:'blocked-during-billing-outage'}));assert.equal(denied.decision,'DENY');assert.equal((await h.executeNative(denied)).requested,false);
 await h.store.record(verifyUsage(proof.bundle,h.context).usage);assert.equal((await h.effects(run.payment)).length,1);assert.deepEqual(await h.counts(),{usage:1,outbox:1,accrued:'50000'});
 return {legitimateEffects:1,unauthorisedEffects:0,subsequentTestAccrual:'50000'};
});
scenario('ambiguous provider response is not blindly re-sent or counted as a paid invoice',async h=>{
 const run=await h.decide();await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed);const proof=await h.reconstruct(run),r=await h.store.record(verifyUsage(proof.bundle,h.context).usage);
 const name=(await h.db.query('select current_database() as name')).rows[0].name,pool=new pg.Pool({host:'127.0.0.1',port:55473,user:'postgres',database:name,options:'-c role=service_role'});let sends=0;
 try{
  const provider={environment:'test',send:async()=>{sends++;throw Error('ACCEPTED_BUT_ACK_LOST');}};
  assert.equal((await dispatchTestMeter(pool,r.id,provider)).status,'UNKNOWN_REQUIRES_PROVIDER_RECONCILIATION');assert.equal((await dispatchTestMeter(pool,r.id,provider)).sent,false);assert.equal(sends,1);
  assert.equal((await h.db.query('select count(*)::int n from public.commercial_invoices')).rows[0].n,0);
 }finally{await pool.end();}
 return {providerCalls:1,outcome:'UNKNOWN_NOT_RESUBMITTED',paidInvoices:0};
});
scenario('UNKNOWN can reconcile to confirmed zero-effect exclusion without consumption or fees',async h=>{
 const run=await h.decide(),missing=await h.reconstruct(run,{missing:true});await h.store.record(verifyUsage(missing.bundle,h.context).usage);
 await h.revoke();assert.equal((await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed)).decision,'DENY');
 const proof=await h.reconstruct(run),usage=verifyUsage(proof.bundle,h.context).usage;assert.equal(usage.eligibility,'EXCLUDED');await h.store.record(usage);
 assert.deepEqual(await h.counts(),{usage:1,outbox:0,accrued:'0'});assert.equal((await h.db.query('select eligibility,units from public.commercial_usage')).rows[0].eligibility,'EXCLUDED');
 return {effects:0,status:'EXCLUDED_AFTER_RECONCILIATION',testAccrual:'0'};
});
scenario('invoice and linked refund/credit events reconcile without double-credit accounting',async h=>{
 const apply=async p=>(await h.db.query('select public.apply_commercial_stripe_event_v1($1::jsonb) as receipt',[p])).rows[0].receipt;
 const invoice={id:'evt_invoice',type:'invoice.paid',created:1800000000,livemode:false,data:{object:{id:'in_qualification',customer:'cus_qualification',currency:'eur',status:'paid',amount_paid:49900,total:49900}}};
 await apply(projectStripeTestEvent(invoice,'acct_qualification'));await apply(projectStripeTestEvent(invoice,'acct_qualification'));
 const note={id:'evt_credit',type:'credit_note.created',created:1800000010,livemode:false,data:{object:{id:'cn_qualification',customer:'cus_qualification',invoice:'in_qualification',currency:'eur',amount:5000,refunds:[{amount_refunded:5000,refund:'re_shared'}]}}};
 await apply(projectStripeTestEvent(note,'acct_qualification'));
 const refund={id:'evt_refund',type:'refund.updated',created:1800000011,livemode:false,data:{object:{id:'re_shared',currency:'eur',amount:5000,status:'succeeded'}}};
 await apply(projectStripeTestEvent(refund,'acct_qualification',{customerId:'cus_qualification',invoiceId:'in_qualification'}));
 assert.equal((await h.db.query('select count(*)::int n from public.commercial_invoices')).rows[0].n,1);
 assert.equal((await h.db.query('select count(*)::int n,sum(amount_micro_eur)::text amount from public.commercial_credits')).rows[0].amount,'50000000');
 assert.equal((await h.db.query('select count(*)::int n from public.commercial_credits')).rows[0].n,1);
 const forged=projectStripeTestEvent({...invoice,data:{object:{...invoice.data.object,total:1}}},'acct_qualification');await assert.rejects(apply(forged),/COMMERCIAL_STRIPE_EVENT_CONFLICT/);
 return {invoices:1,adjustments:1,testCreditMicroEur:'50000000',providerApi:'NOT_RUN'};
});
scenario('monthly and annual upgrades, downgrades, failed payment state and cancellation remain versioned',async h=>{
 const apply=async e=>h.db.query('select public.apply_commercial_stripe_event_v1($1::jsonb)',[projectStripeTestEvent(e,'acct_qualification')]);
 const summary=async()=>(await h.sql.db.query('select public.commercial_summary_v1($1) as summary',[h.tenant])).rows[0].summary;
 await apply(subEvent('evt_monthly'));assert.equal((await summary()).testRecurringMicroEur,'1999000000');
 const annual=subEvent('evt_annual','active',1800000100);Object.assign(annual.data.object.items.data[0].price,{id:'price_annual',unit_amount:6000000,recurring:{interval:'year',interval_count:1,usage_type:'licensed'}});await apply(annual);assert.equal((await summary()).testRecurringMicroEur,'5000000000');
 const lower=subEvent('evt_lower','active',1800000200);Object.assign(lower.data.object.items.data[0].price,{id:'price_growth',unit_amount:49900});await apply(lower);assert.equal((await summary()).testRecurringMicroEur,'499000000');
 await apply(subEvent('evt_failed','past_due',1800000300));assert.equal((await summary()).testRecurringMicroEur,'0');
 await apply(subEvent('evt_canceled','canceled',1800000400));assert.equal((await summary()).testRecurringMicroEur,'0');assert.equal((await summary()).liveRevenue.mrrMicroEur,null);
 return {intervals:['month','year'],upgrade:'APPLIED_TEST',downgrade:'APPLIED_TEST',failedPayment:'NO_TEST_ACTIVE_MRR',canceled:'PRESERVED',liveRevenue:'NOT_ESTABLISHED'};
});
scenario('checkout reservation is single per tenant and contract price; UNKNOWN cannot mint a fresh session',async h=>{
 await h.db.query(`update public.commercial_contracts set terms=terms||$1::jsonb where tenant_id=$2`,[{interval:'month',baseMicroEur:'1999000000',discountBps:1000},h.tenant]);
 await h.db.query(`insert into public.commercial_test_price_bindings(account_id,price_id,pricing_version,plan,interval_unit,amount_micro_eur,enabled) values('acct_qualification','price_existing_test',$1,'business','month',1799100000,true)`,[catalog().version]);
 const reserve=async key=>(await h.sql.db.query("select public.reserve_commercial_checkout_v1($1,$2,'business','month') as receipt",[h.tenant,key])).rows[0].receipt;
 const results=await Promise.all(Array.from({length:10},(_,i)=>reserve('checkout-request-'+i)));assert.equal(results.filter(x=>!x.duplicate).length,1);assert.equal(new Set(results.map(x=>x.id)).size,1);
 await h.db.query("update public.commercial_checkout_attempts set state='UNKNOWN' where tenant_id=$1",[h.tenant]);assert.equal((await reserve('checkout-after-timeout')).state,'UNKNOWN');
 assert.equal((await h.db.query('select count(*)::int n from public.commercial_checkout_attempts')).rows[0].n,1);
 return {reservations:1,attempts:11,state:'UNKNOWN_NO_NEW_SESSION',providerCalls:0};
});
scenario('concurrent legitimate operations use atomic allowance counters, never denials or duplicate observations',async h=>{
 await h.db.query(`update public.commercial_contracts set terms=jsonb_set(terms,'{allowances,protected_transaction}','2') where tenant_id=$1`,[h.tenant]);
 const usages=[];
 for(let i=0;i<6;i++){
  const run=await h.decide(h.payment({requestId:'meter-operation-'+i,amountMinor:100}));assert.equal((await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed)).decision,'ALLOW');
  usages.push(verifyUsage((await h.reconstruct(run)).bundle,h.context).usage);
 }
 await Promise.all(usages.flatMap(u=>[h.store.record(u),h.store.record(u)]));
 assert.deepEqual(await h.counts(),{usage:6,outbox:4,accrued:'200000'});const counter=(await h.db.query('select eligible_units::int n from public.commercial_meter_counters')).rows[0];assert.equal(counter.n,6);
 return {verifiedOperations:6,observations:12,included:2,accruedTestOperations:4,testAccrualMicroEur:'200000',counter:6};
});
scenario('current active verified-agent gauge follows canonical validity and revocation without changing authority',async h=>{
 const first=(await h.sql.db.query('select public.commercial_active_agents_v1($1) as snapshot',[h.tenant])).rows[0].snapshot;assert.equal(first.status,'UNAVAILABLE');assert.equal(first.count,null);
 await h.db.query(`alter table public.operational_entities add column if not exists entity_type text;alter table public.operational_entities add column if not exists lifecycle_state text;
 create table public.operational_entity_native_verifications(enterprise_id uuid,operational_entity_id text,verification_id uuid,credential_id uuid,status text,expires_at timestamptz,verified_at timestamptz,runtime_binding text);
 create table public.operational_entity_native_credentials(enterprise_id uuid,operational_entity_id text,credential_id uuid,state text,revoked_at timestamptz,valid_from timestamptz,expires_at timestamptz);
 create table public.native_entity_identity_evidence(enterprise_id uuid,operational_entity_id text,verification_id uuid,revoked_at timestamptz,expires_at timestamptz);
 create table public.operational_entity_owner_bindings(enterprise_id uuid,operational_entity_id text,state text,effective_from timestamptz,effective_to timestamptz);
 grant select on public.operational_entities,public.operational_entity_native_verifications,public.operational_entity_native_credentials,public.native_entity_identity_evidence,public.operational_entity_owner_bindings to service_role;`);
 const verification=randomUUID(),credential=randomUUID(),agent='commercial-state-fixture';
 await h.db.query("insert into public.operational_entities(enterprise_id,entity_id,entity_type,lifecycle_state) values($1,$2,'ai_agent','active')",[h.tenant,agent]);
 await h.db.query("insert into public.operational_entity_native_verifications values($1,$2,$3,$4,'VERIFIED',now()+interval '1 hour',now(),'RUNTIME_MATCH')",[h.tenant,agent,verification,credential]);
 await h.db.query("insert into public.operational_entity_native_credentials values($1,$2,$3,'ACTIVE',null,now()-interval '5 minutes',now()+interval '1 hour')",[h.tenant,agent,credential]);
 await h.db.query("insert into public.native_entity_identity_evidence values($1,$2,$3,null,now()+interval '1 hour')",[h.tenant,agent,verification]);
 await h.db.query("insert into public.operational_entity_owner_bindings values($1,$2,'CONFIRMED',now()-interval '5 minutes',null)",[h.tenant,agent]);
 const count=async()=>(await h.sql.db.query('select public.commercial_active_agents_v1($1) as snapshot',[h.tenant])).rows[0].snapshot.count;
 assert.equal(await count(),1);await h.db.query("update public.operational_entity_native_credentials set state='REVOKED',revoked_at=now() where credential_id=$1",[credential]);assert.equal(await count(),0);
 assert.equal((await h.db.query('select count(*)::int n from public.commercial_usage')).rows[0].n,0);
 return {source:'CANONICAL_STATE_FIXTURES_NOT_NEW_IDENTITY_QUALIFICATION',activeBefore:1,activeAfterRevocation:0,newCharges:0,authorityChangedByMeter:false};
});
scenario('uncontracted successful modules remain observable but cannot produce surprise fees',async h=>{
 await h.db.query("update public.commercial_contracts set terms=jsonb_set(terms,'{modules}','[\"KYA\"]') where tenant_id=$1",[h.tenant]);
 const run=await h.decide();await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed);const proof=await h.reconstruct(run);
 const receipt=await h.store.record(verifyUsage(proof.bundle,h.context).usage);assert.equal(receipt.chargeMicroEur,'0');assert.equal(receipt.billingReason,'NOT_CONTRACTED');
 assert.deepEqual(await h.counts(),{usage:1,outbox:0,accrued:'0'});const summary=(await h.sql.db.query('select public.commercial_summary_v1($1) as summary',[h.tenant])).rows[0].summary;assert.equal(summary.protectedOutcomes,1);
 return {effects:1,protectedOutcomes:1,commercialEligibility:'EXCLUDED_NOT_CONTRACTED',testAccrualMicroEur:'0'};
});
scenario('used terms and pricing versions are immutable and delayed proof keeps the original price snapshot',async h=>{
 const run=await h.decide(),pending=verifyUsage((await h.reconstruct(run,{missing:true})).bundle,h.context).usage;await h.store.record(pending);
 await assert.rejects(h.db.query("update public.commercial_contracts set terms=jsonb_set(terms,'{ratesMicroEur,protected_transaction}','999999') where tenant_id=$1",[h.tenant]),/COMMERCIAL_USED_CONTRACT_IMMUTABLE/);
 await assert.rejects(h.db.query("update public.commercial_price_versions set catalog=jsonb_set(catalog,'{liveChargingEnabled}','true')"),/COMMERCIAL_PRICE_VERSION_IMMUTABLE/);
 const next=catalog();next.version='commercial-proposal-20261228-v2';await h.db.query('insert into public.commercial_price_versions(version,currency,status,catalog) values($1,$2,$3,$4)',[next.version,next.currency,next.status,next]);
 await h.treasury.commit(h.tenant,run.financial.mandateId,run.signed);const recovered=verifyUsage((await h.reconstruct(run)).bundle,h.context).usage;recovered.pricingVersion=next.version;
 const receipt=await h.store.record(recovered);assert.equal(receipt.pricingVersion,catalog().version);assert.equal(receipt.chargeMicroEur,'50000');
 const row=(await h.db.query('select pricing_version,pricing_snapshot from public.commercial_usage')).rows[0];assert.equal(row.pricing_snapshot.pricingVersion,catalog().version);assert.deepEqual(await h.counts(),{usage:1,outbox:1,accrued:'50000'});
 return {effects:1,originalPricingVersion:row.pricing_version,retroactiveMutation:'REJECTED',testAccrualMicroEur:'50000'};
});
