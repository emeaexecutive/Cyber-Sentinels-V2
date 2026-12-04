import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {swarmSql} from './fixtures/swarm-sql.mjs';
import {createSwarmStore} from '../lib/swarm/store.ts';
import {emptySwarmState,verifySwarmReplay,appendSwarmEvent} from '../lib/swarm/containment.ts';
import {hashCanonical} from '../src/lib/trust-core/hash.ts';
import {projectSwarmReceipt,budgetProjectionEntity} from '../lib/swarm/evidence-projection.ts';
import {recoverCurrentSwarmProjections} from '../lib/swarm/projection-recovery.ts';
import {SocModelBudget} from '../lib/soc/model-budget.ts';
import {createSocFixture} from './fixtures/soc-control.mjs';

const tenant='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
const kinds=['SOC_AGENT_REGISTERED','SOC_ALERT','SOC_INVESTIGATION','SOC_MODEL_RUN','SOC_ASSESSMENT','SOC_RESPONSE','SOC_FEEDBACK','SOC_TRUST_MEMORY','SOC_FAILURE','WATCHTOWER_WARNING','CHIRIVETA_REVIEW'];
function append(state,kind){const body={tenantId:tenant,sequence:state.events.length+1,kind,actorId:'SOC:test-owner',subjectId:'agent:soc-test',at:1700000000000+state.events.length,details:{synthetic:true,authorityConferred:false,canonicalEntityId:'agent:soc-test'},previousHash:state.events.at(-1)?.digest??'0'.repeat(64)};const event={...body,digest:hashCanonical(body)};state.events.push(event);return event;}

test('SOC migration rehearses rollback, forward recovery and actual canonical Replay/Memory inserts',async t=>{
 const {db,persistence}=await swarmSql(t);
 await db.exec('reset role');
 const migration=await readFile(new URL('../supabase/migrations/20261112104809_soc_replay_event_types.sql',import.meta.url),'utf8');
 const constraint=async()=>(await db.query("select pg_get_constraintdef(oid) as value from pg_constraint where conname='operational_entity_native_replay_events_event_type_check'")).rows[0].value;
 const original=await constraint();
 await db.exec('begin');await db.exec(migration.replace(/^begin;$/m,'').replace(/^commit;$/m,''));assert.match(await constraint(),/SWARM_SOC_ALERT/);await db.exec('rollback');assert.equal(await constraint(),original);
 await db.exec(migration);await db.exec(migration);assert.match(await constraint(),/SWARM_SOC_ALERT/);
 await db.query('insert into public.trust_workspaces(id) values($1)',[tenant]);
 await db.query('insert into public.operational_entities values($1,$2)',[tenant,'agent:soc-test']);
 await db.exec('set role service_role');
 const store=createSwarmStore(persistence);
 for(const kind of kinds)await store.transact(tenant,state=>append(state,kind));
 const stored=await persistence.load(tenant);assert.equal(stored.state.events.length,kinds.length);assert.ok(verifySwarmReplay(stored.state.events,tenant));assert.equal(await persistence.load(other),null);
 await db.exec('reset role');
 for(const event of stored.state.events)await projectSwarmReceipt(event,async(table,row)=>{const keys=Object.keys(row);await db.query(`insert into public.${table} (${keys.join(',')}) values (${keys.map((_,i)=>'$'+(i+1)).join(',')})`,Object.values(row));});
 assert.equal(Number((await db.query('select count(*) as n from public.operational_entity_native_replay_events')).rows[0].n),kinds.length);
 assert.equal(Number((await db.query('select count(*) as n from public.trust_memory_index')).rows[0].n),kinds.length);
 await assert.rejects(db.query("update public.operational_entity_native_replay_events set event_type='SWARM_UNDECLARED_ACTION'"),/check constraint/);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query('select public.load_swarm_state_v1($1)',[tenant]),/permission denied/);await assert.rejects(db.query('select * from swarm_private.events'),/permission denied/);await db.exec('reset role');}
});

test('SOC CAS gives one winner for competing versions, isolates tenants and preserves state after failed commits',async t=>{
 const {db,persistence}=await swarmSql(t);
 const state=emptySwarmState(tenant);append(state,'SOC_ALERT');
 const results=await Promise.all(Array.from({length:12},()=>persistence.compareAndSwap(tenant,0,structuredClone(state))));
 assert.equal(results.filter(Boolean).length,1);
 const prior=await persistence.load(tenant),malformed=structuredClone(prior.state);append(malformed,'SOC_RESPONSE');malformed.events[0].details={forged:true};
 await assert.rejects(persistence.compareAndSwap(tenant,prior.version,malformed),/PERSISTENCE_UNAVAILABLE/);
 assert.deepEqual(await persistence.load(tenant),prior);
 await assert.rejects(persistence.compareAndSwap(other,0,state),/PERSISTENCE_UNAVAILABLE/);
 assert.equal(await persistence.load(other),null);
 const stores=Array.from({length:5},()=>createSwarmStore(persistence));
 await Promise.all(stores.map(store=>store.transact(tenant,s=>append(s,'SOC_INVESTIGATION'))));
 const recovered=await persistence.load(tenant);assert.equal(recovered.state.events.length,6);assert.ok(verifySwarmReplay(recovered.state.events,tenant));
 await db.exec('reset role');await assert.rejects(db.query('delete from swarm_private.events where tenant_id=$1',[tenant]),/APPEND_ONLY/);
 t.diagnostic(process.env.TENENTE_LOCAL_PG_PORT?'Independent PostgreSQL connections arbitrate actual lock contention':'PGlite serializes SQL; competing CAS versions verified, not multi-connection lock-race proof');
});

test('accepted Watchtower and SOC receipts project warning IDs through their canonical entity',async t=>{
 const {db}=await swarmSql(t);
 await db.exec('reset role');
 const migration=await readFile(new URL('../supabase/migrations/20261112104809_soc_replay_event_types.sql',import.meta.url),'utf8');
 await db.exec(migration);
 await db.query('insert into public.trust_workspaces(id) values($1)',[tenant]);
 await db.query('insert into public.operational_entities values($1,$2)',[tenant,'ALSAMORA']);
 const f=await createSocFixture(t),alert=await f.alert(),state=await f.h.read();
 const events=state.events.filter(event=>['WATCHTOWER_WARNING','SOC_ALERT'].includes(event.kind));
 assert.equal(events.length,2);
 assert.ok(events.every(event=>event.subjectId===alert.subjectId&&event.subjectId!=='ALSAMORA'));
 for(const event of events)await projectSwarmReceipt(event,async(table,row)=>{const keys=Object.keys(row);await db.query(`insert into public.${table} (${keys.join(',')}) values (${keys.map((_,i)=>'$'+(i+1)).join(',')})`,Object.values(row));});
 const rows=(await db.query('select operational_entity_id,event_type,evidence_references from public.operational_entity_native_replay_events order by event_type')).rows;
 assert.deepEqual(rows.map(row=>row.operational_entity_id),['ALSAMORA','ALSAMORA']);
 assert.deepEqual(rows.map(row=>row.event_type),['SWARM_SOC_ALERT','SWARM_WATCHTOWER_WARNING']);
 assert.ok(rows.every(row=>row.evidence_references.includes(`warning:${alert.subjectId}`)));
});

test('real model-budget receipts and legacy causal bindings recover through canonical Replay FKs and advance past later SOC work',async t=>{
 const {db}=await swarmSql(t);await db.exec('reset role');
 for(const file of ['20261112104809_soc_replay_event_types.sql','20261112141743_soc_model_budget_replay.sql'])await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 await db.query('insert into public.trust_workspaces(id) values($1)',[tenant]);
 // This is the real canonical entity in the signed fixture warning. No alert
 // digest or invented entity is inserted to satisfy the Replay foreign key.
 await db.query('insert into public.operational_entities values($1,$2)',[tenant,'ALSAMORA']);
 const f=await createSocFixture(t,{investigate:async()=>({authority:'NONE'})});
 f.deps.modelBudget=new SocModelBudget({store:f.h.store,now:f.h.deps.now,verifyBilling:async(_tenant,evidence)=>evidence},f.deps.modelBudget.configuration);
 const alert=await f.ready();
 const reservation=(await f.h.read()).events.find(event=>event.kind==='SOC_MODEL_BUDGET_RESERVED');
 await assert.rejects(f.deps.modelBudget.reserve(tenant,alert.digest,'retry:projection','ALSAMORA'),/RETRY_LIMIT/);
 await f.deps.modelBudget.reconcile(tenant,reservation.digest,{tenantId:tenant,reservationDigest:reservation.digest,provider:'fixture',model:'mocked-transport',chargedMicros:3,invoiceLineId:'invoice:projection:1',evidenceRef:'independent:projection:1'});
 await f.soc.feedback(tenant,'operator',alert.digest,false);
 const fresh=(await f.h.read()).events.filter(event=>event.kind.startsWith('SOC_MODEL_BUDGET_'));
 assert.deepEqual(new Set(fresh.map(event=>event.kind)),new Set(['SOC_MODEL_BUDGET_RESERVED','SOC_MODEL_BUDGET_UNKNOWN','SOC_MODEL_BUDGET_DENIED','SOC_MODEL_BUDGET_RECONCILED']));
 assert.ok(fresh.every(event=>event.details.canonicalEntityId==='ALSAMORA'&&event.subjectId===alert.digest));
 // Reproduce the historical, correctly hashed record shape without changing
 // any stored receipt. Recovery derives its entity from the causal signed alert.
 await f.h.store.transact(tenant,state=>{
  const legacy=appendSwarmEvent(state,f.h.deps.now(),'SOC_MODEL_BUDGET_RESERVED','Sentinel-Copilot',alert.digest,{investigationId:alert.digest,scope:'historical:projection'});
  appendSwarmEvent(state,f.h.deps.now(),'SOC_MODEL_BUDGET_UNKNOWN','Sentinel-Copilot',alert.digest,{reservationDigest:legacy.digest});
 });
 const later=await f.soc.feedback(tenant,'operator',alert.digest,true),events=(await f.h.read()).events;
 let position=reservation.sequence-1;
 const cursor={read:async()=>position,advance:async(expected,next)=>{assert.equal(position,expected);position=next;return position;}};
 const recovered=await recoverCurrentSwarmProjections(tenant,async()=>events,cursor,event=>projectSwarmReceipt(event,async(table,row)=>{const keys=Object.keys(row);await db.query(`insert into public.${table} (${keys.join(',')}) values (${keys.map((_,i)=>'$'+(i+1)).join(',')})`,Object.values(row));},budgetProjectionEntity(event,events)));
 assert.equal(position,events.length);assert.equal(recovered.through,events.length);
 const rows=(await db.query('select operational_entity_id,event_type,payload from public.operational_entity_native_replay_events')).rows;
 assert.equal(rows.length,events.length-reservation.sequence+1);
 assert.ok(rows.every(row=>row.operational_entity_id==='ALSAMORA'));
 assert.equal(rows.filter(row=>row.event_type.startsWith('SWARM_SOC_MODEL_BUDGET_')).length,6);
 assert.ok(rows.some(row=>row.payload.swarmReceipt===later.digest));
 assert.equal((await recoverCurrentSwarmProjections(tenant,async()=>events,cursor,async()=>assert.fail('completed journal must not repeat'))).projected,0);
 const foreign=structuredClone(events);const selected=foreign.find(event=>event.digest===reservation.digest);selected.details.canonicalEntityId='foreign:entity';
 assert.throws(()=>budgetProjectionEntity(selected,foreign),/BINDING/);
});

test('an orphan budget record fails recovery without being skipped or advancing its cursor',async t=>{
 const f=await createSocFixture(t),alert=await f.alert();
 const before=(await f.h.read()).events.length;
 const orphan=await f.h.store.transact(tenant,state=>appendSwarmEvent(state,f.h.deps.now(),'SOC_MODEL_BUDGET_UNKNOWN','Sentinel-Copilot',alert.digest,{reservationDigest:'missing:reservation'}));
 const events=(await f.h.read()).events;let position=before,writes=0;
 await assert.rejects(recoverCurrentSwarmProjections(tenant,async()=>events,{read:async()=>position,advance:async(_expected,next)=>{position=next;return next;}},event=>projectSwarmReceipt(event,async()=>{writes++;},budgetProjectionEntity(event,events))),/PROJECTION_BINDING/);
 assert.equal(position,before);assert.equal(writes,0);
 assert.equal(events.at(-1).digest,orphan.digest);
});
