// Actual PostgreSQL boundary tests. Fixtures are test schemas, never hosted acceptance.
import test,{before,after,mock} from 'node:test';
import Module from 'node:module';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {normalizeConsentPersistResult} from '../src/lib/consent/persistence-result.ts';
import {verifyConsentReceipt,signConsentReceipt} from '../src/lib/consent/receipt.ts';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import {createScopedApplicationPort} from '../lib/qualification/scoped-application-client.ts';
import {prepareRelationPins} from '../security/qualification/catalog-pins.mjs';
const port=Number(process.env.NATIVE_CURRENT_PG_PORT??55643);
assert.ok(port===55643||(port===55473&&process.env.TENENTE_LOCAL_PG_PORT==='55473')||(port===5432&&process.env.CI==='true'));
const config={host:'127.0.0.1',port,user:'postgres',password:process.env.NATIVE_CURRENT_PG_PASSWORD,database:'postgres',connectionTimeoutMillis:3000};
const database='scoped_application_'+randomUUID().replaceAll('-','');
const bootstrapRole='scoped_bootstrap_'+randomUUID().replaceAll('-','');
const bootstrapPassword=randomBytes(32).toString('hex');
const tenant=randomUUID(),other=randomUUID(),owner=randomUUID(),clientId=randomUUID(),foreignClient=randomUUID(),key=randomUUID(),foreignKey=randomUUID(),entity='agent:synthetic',foreignEntity='agent:foreign',tx=randomUUID(),foreignTx=randomUUID(),review=randomUUID(),foreignReview=randomUUID(),authority=randomUUID(),foreignAuthority=randomUUID();
const run='qualification:pg-boundaries';let admin,db,login,sourceClient,system;const createdRoles=[];
const bundle=readFileSync('security/qualification/scoped-application.sql','utf8');
async function invoke(command){return (await login.query('select qualification31.execute($1,$2,$3,$4) as result',[tenant,owner,run,command])).rows[0].result;}
before(async()=>{
 admin=new pg.Client(config);await admin.connect();
 for(const role of ['anon','authenticated','service_role'])if(!(await admin.query('select 1 from pg_roles where rolname=$1',[role])).rowCount){await admin.query(`create role ${role} nologin`);createdRoles.push(role);}
 await admin.query(`create role ${bootstrapRole} login nosuperuser createrole bypassrls password '${bootstrapPassword}'`);
 await admin.query(`create database ${database} owner ${bootstrapRole}`);db=new pg.Client({...config,database,user:bootstrapRole,password:bootstrapPassword});await db.connect();
 system=new pg.Client({...config,database});await system.connect();
 await db.query("create schema auth; create function auth.role() returns text language sql stable as $$select current_setting('request.jwt.claim.role',true)$$; grant usage on schema auth to public");
 const relationRows=[...bundle.matchAll(/\('([a-z_0-9]+)',(null|'[a-z_0-9]+'),'(?:tenant|owner|global)',(?:true|false)\)/g)];
 for(const [,name,scope] of relationRows){
  const scopeColumn=scope==='null'?null:scope.slice(1,-1);
  const cols=new Map([['id','uuid'],['enterprise_id','uuid'],['tenant_id','uuid'],['workspace_id','uuid'],['user_id','uuid'],['created_by','uuid'],['client_id','uuid'],['entity_id','text'],['accountable_owner_id','text'],['operational_entity_id','text'],['challenge_id','uuid'],['transaction_id','uuid'],['actor_id','uuid'],['requested_client_id','uuid'],['contract_id','uuid'],['subject_id','text'],['status','text'],['revoked_at','timestamptz'],['name','text'],['role','text']]);
  if(scopeColumn)cols.set(scopeColumn,'uuid');
  if(!['consent_receipts','trust_event_chain_heads'].includes(name))await db.query(`create table public.${name}(${[...cols].map(([column,type])=>`${column} ${type}`).join(',')})`);
 }
 await db.query('alter table public.api_keys add column expires_at timestamptz,add column scopes text[],add column key_prefix text');
 await db.query(`alter table public.operational_entities add column organization_reference text;
 alter table public.operational_entity_owner_bindings add column owner_binding_id uuid default gen_random_uuid(),add column organization_id text,add column state text,add column approved_by uuid,add column approval_reference text,add column effective_from timestamptz,add column supersedes_owner_binding_id uuid;
 alter table public.operational_entity_native_credentials add column signing_key_id text,add column algorithm text,add column public_jwk jsonb,add column credential_fingerprint text,add column valid_from timestamptz,add column expires_at timestamptz,add column authorized_by uuid,add column authorization_reference text;
 alter table public.operational_entity_native_replay_events add column event_id uuid,add column event_type text,add column actor_reference text,add column attribution text,add column evidence_references jsonb,add column reason_codes jsonb,add column payload jsonb,add column occurred_at timestamptz,add column event_digest text;
 alter table public.native_entity_identity_evidence add column credential_fingerprint text,add column evidence_id uuid,add column expires_at timestamptz,add column verified_at timestamptz;
 alter table public.operational_entity_native_challenges add column nonce_hash text,add column audience text,add column issuer text,add column subject text,add column manifest_digest text,add column signing_key_id text,add column issued_at timestamptz,add column expires_at timestamptz,add column issued_by uuid;
 alter table public.operational_entity_manifests add column manifest_digest text,add column signing_key_id text,add column issued_at timestamptz,add column expires_at timestamptz;
 alter table public.trust_memory_index add column domain_key text,add column memory_type text,add column source_id text,add column occurred_at timestamptz,add column summary jsonb;
 alter table public.trust_architecture_audit_log add column action text,add column actor_reference text,add column target_type text,add column target_id text,add column correlation_id uuid,add column metadata jsonb;`);

 await db.query('alter table public.operational_entity_manifests add column manifest_id uuid; alter table public.operational_entity_native_credentials add column credential_id uuid,add column rotated_from_credential_id uuid,add column state text,add column updated_at timestamptz');
 await db.query('alter table public.operational_entity_native_challenges add column manifest_id uuid,add column credential_id uuid,add column consumed_at timestamptz');
 await db.query('alter table public.evidence_graph_nodes add column node_id uuid; alter table public.evidence_objects add column evidence_id uuid; alter table public.native_entity_identity_evidence add column revocation_reason text');
 // The consent path exercises actual product table definitions and writers,
 // not a substitute receipt algorithm or mocked database response.
 await db.query('alter table public.trust_workspaces add primary key(id)');
 await db.query('create function auth.uid() returns uuid language sql stable as $$select null::uuid$$; create function public.user_can_access_trust_workspace(uuid) returns boolean language sql stable as $$select false$$; create table public.trust_events(id uuid primary key,event_type text,actor_type text,actor_label text,event_source text,metadata jsonb,created_at timestamptz)');
 const foundation=readFileSync('supabase/migrations/202607200001_canonical_trust_event_foundation.sql','utf8');
 await db.query(foundation.slice(foundation.indexOf('alter table public.trust_events'),foundation.indexOf('create unique index')));
 const tableDefinition=(sql,name)=>{const match=new RegExp('create table (?:if not exists )?public\\.'+name+' \\(').exec(sql);assert.ok(match,'Missing actual table '+name);const end=sql.indexOf('\n);',match.index);return sql.slice(match.index,end+3);};
 for(const name of ['trust_event_envelopes','trust_event_chain_heads','trust_event_links','trust_event_audit'])await db.query(tableDefinition(foundation,name));
 const consent=readFileSync('supabase/migrations/202607200002_enterprise_trust_consent_manager.sql','utf8');
 for(const name of ['consent_receipts','consent_preferences','consent_events','consent_audit_log'])await db.query(tableDefinition(consent,name));
 const receiptTrigger=consent.slice(consent.indexOf('create or replace function public.prevent_consent_history_mutation'),consent.indexOf('create or replace function public.persist_consent_change_v1'));
 await db.query(receiptTrigger);
 const persist=consent.slice(consent.indexOf('create or replace function public.persist_consent_change_v1'),consent.indexOf('create or replace function public.create_consent_policy_v1'));
 await db.query(readFileSync('supabase/migrations/20260822124942_repair_production_consent_event_metadata.sql','utf8'));
 await db.query(persist);
 await db.query('revoke execute on all functions in schema public from public');
 await db.query(bundle);
 await db.query('insert into qualification31.bindings values($1,$2,$3,$4,clock_timestamp()+interval \'1 hour\')',['qualification31_login',tenant,owner,run]);
 await db.query("insert into public.account_access_approvals(user_id,status) values($1,'APPROVED')",[owner]);
 await db.query('insert into public.trust_workspaces(id,created_by) values($1,$2)',[tenant,owner]);
 await db.query('insert into public.api_keys(id,tenant_id,client_id,created_by,status) values($1,$2,$3,$4,\'active\'),($5,$6,$7,$4,\'active\')',[key,tenant,clientId,owner,foreignKey,other,foreignClient]);
 await db.query('insert into public.operational_entities(enterprise_id,entity_id,accountable_owner_id) values($1,$2,$3),($4,$5,$3)',[tenant,entity,owner,other,foreignEntity]);
 await db.query('insert into public.canonical_trust_transactions(enterprise_id,transaction_id,actor_id) values($1,$2,$3),($4,$5,$6)',[tenant,tx,clientId,other,foreignTx,foreignClient]);
 await db.query('insert into public.trust_contracts(enterprise_id,contract_id,subject_id) values($1,$2,$3),($4,$5,$6)',[tenant,authority,entity,other,foreignAuthority,foreignEntity]);
 await db.query('insert into public.trust_manual_reviews(tenant_id,id,requested_client_id) values($1,$2,$3),($4,$5,$6)',[tenant,review,clientId,other,foreignReview,foreignClient]);
 await db.query('create table public.public_api_rate_limit_windows(tenant_id uuid,client_id uuid,route_class text,window_started_at timestamptz,request_count integer,updated_at timestamptz,primary key(tenant_id,client_id,route_class,window_started_at))');
 // Execute the actual immutable product RPC definition, not a substitute algorithm.
 await db.query(readFileSync('supabase/migrations/20260829094528_harden_public_api_rate_limit_isolation.sql','utf8'));
 await db.query("update qualification31.rpcs set expected_signature=format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)),expected_owner=pg_get_userbyid(p.proowner),expected_definition_sha256=encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'),enabled=true from pg_proc p join pg_namespace n on n.oid=p.pronamespace where function_name=p.proname and n.nspname='public' and function_name='consume_public_api_rate_limit_v1'");
 await db.query('grant execute on function public.consume_public_api_rate_limit_v1(uuid,uuid,text,integer,integer) to qualification31_owner');
 await db.query("update qualification31.rpcs set expected_signature=format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)),expected_owner=pg_get_userbyid(p.proowner),expected_definition_sha256=encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'),enabled=true from pg_proc p join pg_namespace n on n.oid=p.pronamespace where function_name=p.proname and n.nspname='public' and function_name='persist_consent_change_v1'");
 await db.query('grant execute on function public.persist_consent_change_v1(jsonb,text,text,text,jsonb,uuid) to qualification31_owner');
 await db.query("insert into qualification31.function_dependencies select format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)),encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'),pg_get_userbyid(p.proowner) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='consume_public_api_rate_limit_v1'");
 await db.query("insert into qualification31.relation_dependencies values('operational_entities',qualification31.relation_state('operational_entities'))");
 // The actual non-superuser bootstrap administrator retains ADMIN-only control
 // and can rotate the login credential after the bootstrap transaction commits.
 const password=randomBytes(32).toString('hex');await db.query(`alter role qualification31_login password '${password}'`);
 const firstHash=(await system.query("select rolpassword from pg_authid where rolname='qualification31_login'")).rows[0].rolpassword;
 const rotatedPassword=randomBytes(32).toString('hex');await db.query(`alter role qualification31_login password '${rotatedPassword}'`);
 assert.equal((await system.query("select rolpassword from pg_authid where rolname='qualification31_login'")).rows[0].rolpassword!==firstHash,true);
 login=new pg.Client({...config,database,user:'qualification31_login',password:rotatedPassword});await login.connect();
 sourceClient=createScopedApplicationPort(invoke);
});
after(async()=>{await login?.end();await db?.end();await system?.end();if(admin){await admin.query(`drop database ${database} with (force)`);await admin.query('drop role if exists qualification31_login; drop role if exists qualification31_owner');await admin.query(`drop role ${bootstrapRole}`);for(const role of createdRoles)await admin.query(`drop role ${role}`);await admin.end();}});

process.env.NODE_PATH=fileURLToPath(new URL('./fixtures',import.meta.url));Module._initPaths();
let lastConsentArgs;
mock.module(new URL('../src/lib/consent/repository.ts',import.meta.url).href,{namedExports:{consentRepository:()=>({
 async chainHead(enterpriseId){const result=await sourceClient.from('trust_event_chain_heads').select('last_sequence,last_event_hash').eq('enterprise_id',enterpriseId).eq('partition_key','default').maybeSingle();return {sequence:Number(result.data?.last_sequence??0),eventHash:result.data?.last_event_hash??null};},
 async persist(input){lastConsentArgs={p_receipt:input.receipt,p_subject_key:input.subjectKey,p_idempotency_key:input.idempotencyKey,p_request_hash:input.requestHash,p_trust_events:input.trustEvents,p_correlation_id:input.correlationId};const result=await sourceClient.rpc('persist_consent_change_v1',lastConsentArgs);return normalizeConsentPersistResult(result.data);}
})}});
mock.module(new URL('../lib/supabase/service-role.ts',import.meta.url).href,{namedExports:{createServiceRoleClient:()=>sourceClient}});
mock.module(new URL('../src/lib/continuous-trust/signal-service.ts',import.meta.url).href,{namedExports:{ingestContinuousTrustSignal:async()=>{throw Error('NOT_EXERCISED_IN_CREDENTIAL_REGISTRATION');}}});
const {registerNativeCredential,revokeNativeCredential,issueStoredNativeChallenge}=await import('../lib/operational-entities/native-verification-server.ts');
const {grantExternalAuthority}=await import('../lib/public-api/v1/runtime.ts');
const {persistConsentChoice}=await import('../src/lib/consent/service.ts');
const consentSubject='user:'+createHash('sha256').update('consent-user-v1:'+owner).digest('hex');
const consentContext={enterpriseId:tenant,userId:owner,anonymousToken:randomUUID(),anonymousIdHash:'a'.repeat(64),subjectKey:consentSubject,relatedSubjectKeys:[consentSubject],regionProfile:'GLOBAL_DEFAULT',coarseCountry:null,language:'en',userAgentHash:null};
const consentInput=action=>({context:consentContext,action,choices:{essential:true,functional:true,analytics:false,ai_improvements:false,marketing:false},policyVersion:'2026-07-20.1',idempotencyKey:randomUUID(),correlationId:randomUUID(),source:'preferences'});

test('authenticated owner consent persists real receipts, withdrawal, event chain and paginated history',async()=>{
 const accepted=await persistConsentChoice(consentInput('SAVE_PREFERENCES'));
 const withdrawn=await persistConsentChoice(consentInput('WITHDRAW'));
 assert.notEqual(accepted.receiptReference,withdrawn.receiptReference);
 const receipts=(await db.query('select canonical_receipt from public.consent_receipts order by occurred_at,receipt_id')).rows;
 assert.equal(receipts.length,2);for(const r of receipts)assert.equal(verifyConsentReceipt(r.canonical_receipt),true);
 assert.equal((await db.query('select categories->>\'functional\' as functional from public.consent_preferences')).rows[0].functional,'false');
 assert.equal((await db.query('select count(*) from public.trust_events')).rows[0].count,'4');
 assert.equal((await db.query('select count(*) from public.consent_audit_log')).rows[0].count,'2');
 const first=await sourceClient.from('consent_receipts').select('receipt_id,occurred_at,consent_action').eq('enterprise_id',tenant).in('subject_key',[consentSubject]).order('occurred_at',{ascending:false}).order('receipt_id',{ascending:false}).limit(1);
 const cursor=first.data[0],timestamp=new Date(cursor.occurred_at).toISOString();
 const second=await sourceClient.from('consent_receipts').select('receipt_id').eq('enterprise_id',tenant).in('subject_key',[consentSubject]).order('occurred_at',{ascending:false}).order('receipt_id',{ascending:false}).limit(1).or(`occurred_at.lt.${timestamp},and(occurred_at.eq.${timestamp},receipt_id.lt.${cursor.receipt_id})`);
 assert.equal(second.data.length,1);assert.notEqual(second.data[0].receipt_id,cursor.receipt_id);
 await assert.rejects(login.query('select * from public.consent_receipts'),/permission denied/);
 await assert.rejects(async()=>await sourceClient.from('consent_receipts').insert({enterprise_id:tenant,user_id:owner}),/SCOPED_OPERATION_DENIED/);
});

test('occupied foreign tenant and same-tenant other-owner receipts remain unreadable',async()=>{
 const template=(await db.query('select * from public.consent_receipts order by receipt_id limit 1')).rows[0];
 await db.query('insert into public.trust_workspaces(id,created_by) values($1,$2)',[other,owner]);
 const differentOwner=randomUUID(),foreignSubject='user:'+createHash('sha256').update('consent-user-v1:'+differentOwner).digest('hex');
 // Adversarial read fixtures are inserted by the isolated fixture administrator;
 // they are never presented as authenticated onboarding or audited mutations.
 for(const [enterpriseId,userId,subject] of [[other,owner,consentSubject],[tenant,differentOwner,foreignSubject]]){
  const receipt=signConsentReceipt({...template.canonical_receipt,receiptId:randomUUID(),enterpriseId,userId});
  const changes={receipt_id:receipt.receiptId,enterprise_id:enterpriseId,user_id:userId,subject_key:subject,canonical_receipt:receipt,receipt_hash:receipt.receiptHash,idempotency_key:randomUUID()};
  await db.query('insert into public.consent_receipts select (jsonb_populate_record(null::public.consent_receipts,to_jsonb(r)||$1::jsonb)).* from public.consent_receipts r where receipt_id=$2',[changes,template.receipt_id]);
 }
 assert.equal((await db.query('select count(*) from public.consent_receipts')).rows[0].count,'4');
 assert.equal((await sourceClient.from('consent_receipts').select('receipt_id')).data.length,2);
 assert.deepEqual((await sourceClient.from('consent_receipts').select('receipt_id').eq('enterprise_id',other)).data,[]);
 assert.deepEqual((await sourceClient.from('consent_receipts').select('receipt_id').in('subject_key',[foreignSubject])).data,[]);
});

test('consent persists no rows after current approval revocation or run expiry',async()=>{
 const count=(await db.query('select count(*) from public.consent_receipts')).rows[0].count;
 try{
  await db.query("update public.account_access_approvals set status='PENDING' where user_id=$1",[owner]);
  await assert.rejects(sourceClient.rpc('persist_consent_change_v1',lastConsentArgs),/SCOPED_CURRENT_OWNER_APPROVAL_REQUIRED/);
 }finally{await db.query("update public.account_access_approvals set status='APPROVED' where user_id=$1",[owner]);}
 try{
  await db.query("update qualification31.bindings set expires_at=clock_timestamp()-interval '1 second'");
  await assert.rejects(sourceClient.rpc('persist_consent_change_v1',lastConsentArgs),{code:'P0002'});
 }finally{await db.query("update qualification31.bindings set expires_at=clock_timestamp()+interval '1 hour'");}
 assert.equal((await db.query('select count(*) from public.consent_receipts')).rows[0].count,count);
});

test('consent owner, tenant and nested event bindings reject forged calls with zero writes',async()=>{
 const before=(await db.query('select count(*) from public.consent_receipts')).rows[0].count;
 for(const mutate of [a=>a.p_receipt.enterpriseId=other,a=>a.p_receipt.userId=randomUUID(),a=>{a.p_receipt.userId=null;a.p_receipt.anonymousId='b'.repeat(64);a.p_subject_key='anonymous:'+'b'.repeat(64);},a=>a.p_receipt.anonymousId='b'.repeat(64),a=>a.p_subject_key='anonymous:'+'a'.repeat(64),a=>a.p_trust_events[0].subject.id='user:forged',a=>a.p_trust_events[1].actor.id='user:forged',a=>a.p_trust_events[1].enterpriseId=other,a=>a.p_trust_events[0].normalizedFacts.receiptReference='consent-receipt:'+randomUUID()]){
  const args=structuredClone(lastConsentArgs);mutate(args);await assert.rejects(sourceClient.rpc('persist_consent_change_v1',args),/SCOPED_CONSENT_(?:OWNER|EVENT_BINDING)_DENIED/);
 }
 assert.equal((await db.query('select count(*) from public.consent_receipts')).rows[0].count,before);
 assert.deepEqual((await sourceClient.from('consent_receipts').select('receipt_id').eq('enterprise_id',other)).data,[]);
});

test('consent adds no policy-admin mutation and database cursor validation is independent of the client',async()=>{
 await assert.rejects(sourceClient.rpc('create_consent_policy_v1',{}),/SCOPED_RPC_DENIED/);
 const cursor={op:'consent_cursor',occurredAt:'2026-11-29T10:00:00.000Z',receiptId:randomUUID()};
 await assert.rejects(invoke({relation:'operational_entities',action:'select',columns:'entity_id',filters:[{op:'or',terms:[cursor,{op:'eq',column:'entity_id',value:entity}]}]}),/SCOPED_CONSENT_CURSOR_RELATION_DENIED/);
 await assert.rejects(invoke({relation:'consent_receipts',action:'select',columns:'receipt_id',filters:[{...cursor,occurredAt:"2026-11-29T10:00:00.000Z');select true;--"}]}),/SCOPED_CONSENT_CURSOR_DENIED/);
});

test('source port persists real rows only inside immutable synthetic tenant; direct SQL is denied',async()=>{
 const bootstrap=(await db.query('select current_user,rolsuper,rolcreaterole,rolbypassrls from pg_roles where rolname=current_user')).rows[0];
 assert.equal(bootstrap.current_user,bootstrapRole);assert.equal(bootstrap.rolsuper,false);assert.equal(bootstrap.rolcreaterole,true);assert.equal(bootstrap.rolbypassrls,true);
 const assertion=bundle.match(/create function qualification31\.assert_privileges\(\)[\s\S]*? as \$\$([\s\S]*?)\$\$;/)[1];
 await db.query('do $managed_catalog_check$'+assertion+'$managed_catalog_check$;');
 assert.equal((await db.query("select has_schema_privilege('qualification31_owner','qualification31','CREATE') as create_schema")).rows[0].create_schema,false);
 const lifecycle=(await db.query("select m.admin_option,m.inherit_option,m.set_option from pg_auth_members m join pg_roles r on r.oid=m.roleid where r.rolname in ('qualification31_login','qualification31_owner') and m.member=(select oid from pg_roles where rolname=current_user)")).rows;
 assert.equal(lifecycle.length,2);for(const membership of lifecycle)assert.deepEqual(membership,{admin_option:true,inherit_option:false,set_option:false});
 await assert.rejects(db.query('set role qualification31_owner'),/permission denied/);
 await assert.rejects(login.query('set role qualification31_owner'),/permission denied/);
 assert.equal((await login.query('select session_user')).rows[0].session_user,'qualification31_login');
 await assert.rejects(login.query('select qualification31.bound()'),/permission denied/);
 await assert.rejects(login.query("select qualification31.relation_state('api_keys')"),/permission denied/);
 const observed=await sourceClient.from('operational_entities').select('entity_id').eq('enterprise_id',tenant);assert.deepEqual(observed.data,[{entity_id:entity}]);
 assert.deepEqual((await sourceClient.from('operational_entities').select('entity_id').eq('enterprise_id',other)).data,[]);
 await assert.rejects(async()=>await sourceClient.from('operational_entities').insert({enterprise_id:other,entity_id:'forbidden'}),/TENANT_DENIED/);
 await sourceClient.from('operational_entities').insert({enterprise_id:tenant,entity_id:'agent:persisted',accountable_owner_id:owner});
 assert.equal((await db.query("select count(*) from public.operational_entities where entity_id='agent:persisted'")).rows[0].count,'1');
 await assert.rejects(login.query('select * from public.api_keys'),/permission denied/);
 await assert.rejects(login.query('select public.consume_public_api_rate_limit_v1($1,$2,\'read\',10,60)',[tenant,clientId]),/permission denied/);
});
test('native verification and evidence cannot be forged or revived through generic writes',async()=>{
 const privileges=(await db.query("select has_table_privilege('qualification31_owner','public.operational_entity_native_verifications','INSERT,UPDATE') as verification_write,has_table_privilege('qualification31_owner','public.native_entity_identity_evidence','INSERT,UPDATE') as evidence_write,has_column_privilege('qualification31_owner','public.native_entity_identity_evidence','revoked_at','UPDATE') as evidence_revoke")).rows[0];
 assert.deepEqual(privileges,{verification_write:false,evidence_write:false,evidence_revoke:true});
 for(const relation of ['operational_entity_native_verifications','native_entity_identity_evidence']){
  await assert.rejects(async()=>await sourceClient.from(relation).insert({enterprise_id:tenant,operational_entity_id:entity,status:'VERIFIED'}),/SCOPED_(?:RPC_ONLY_WRITE|OPERATION)_DENIED/);
  assert.equal((await db.query(`select count(*) from public.${relation}`)).rows[0].count,'0');
 }
 await assert.rejects(async()=>await sourceClient.from('operational_entity_native_verifications').update({status:'VERIFIED'}).eq('operational_entity_id',entity),/SCOPED_(?:RPC_ONLY_WRITE|OPERATION)_DENIED/);
 await assert.rejects(async()=>await sourceClient.from('operational_entity_native_credentials').update({state:'ACTIVE'}).eq('operational_entity_id',entity),/SCOPED_RPC_ONLY_WRITE_DENIED/);
 await assert.rejects(async()=>await sourceClient.from('operational_entity_native_challenges').update({status:'VERIFIED'}).eq('operational_entity_id',entity),/SCOPED_RPC_ONLY_WRITE_DENIED/);
 const evidenceId=randomUUID();await db.query('insert into public.native_entity_identity_evidence(id,enterprise_id,operational_entity_id) values($1,$2,$3)',[evidenceId,tenant,entity]);
 try{
  const revokedAt=new Date().toISOString();
  await sourceClient.from('native_entity_identity_evidence').update({revoked_at:revokedAt,revocation_reason:'Synthetic operator revocation'}).eq('id',evidenceId);
  assert.equal((await db.query('select revoked_at is not null as revoked from public.native_entity_identity_evidence where id=$1',[evidenceId])).rows[0].revoked,true);
  await assert.rejects(async()=>await sourceClient.from('native_entity_identity_evidence').update({revoked_at:null}).eq('id',evidenceId),/SCOPED_RPC_ONLY_WRITE_DENIED/);
  await assert.rejects(async()=>await sourceClient.from('native_entity_identity_evidence').update({status:'VERIFIED',revoked_at:revokedAt,revocation_reason:'forged'}).eq('id',evidenceId),/SCOPED_RPC_ONLY_WRITE_DENIED/);
 }finally{await db.query('delete from public.native_entity_identity_evidence where id=$1',[evidenceId]);}
 const ancestor=randomUUID(),pending=randomUUID(),manifest=randomUUID(),challenge=randomUUID();
 await db.query("insert into public.operational_entity_native_credentials(enterprise_id,operational_entity_id,credential_id,state) values($1,$2,$3,'ACTIVE')",[tenant,entity,ancestor]);
 await db.query('insert into public.operational_entity_manifests(enterprise_id,operational_entity_id,manifest_id) values($1,$2,$3)',[tenant,entity,manifest]);
 try{
  const rotation={enterprise_id:tenant,operational_entity_id:entity,credential_id:pending,rotated_from_credential_id:ancestor,state:'ACTIVE'};
  await assert.rejects(async()=>await sourceClient.from('operational_entity_native_credentials').insert(rotation),/SCOPED_RPC_ONLY_WRITE_DENIED/);
  await sourceClient.from('operational_entity_native_credentials').insert({...rotation,state:'PENDING'});
  assert.equal((await db.query('select state from public.operational_entity_native_credentials where credential_id=$1',[pending])).rows[0].state,'PENDING');
  const revokedAt=new Date().toISOString();await sourceClient.from('operational_entity_native_credentials').update({state:'REVOKED',revoked_at:revokedAt,updated_at:revokedAt}).eq('credential_id',pending);
  assert.equal((await db.query('select state from public.operational_entity_native_credentials where credential_id=$1',[pending])).rows[0].state,'REVOKED');
  await db.query("update public.operational_entity_manifests set manifest_digest=$1,signing_key_id='synthetic-key',status='ACTIVE',expires_at=now()+interval '1 hour' where manifest_id=$2",['a'.repeat(64),manifest]);
  await db.query("update public.operational_entity_native_credentials set signing_key_id='synthetic-key',valid_from=now()-interval '1 minute' where credential_id=$1",[ancestor]);
  const issued={enterprise_id:tenant,operational_entity_id:entity,challenge_id:challenge,manifest_digest:'a'.repeat(64),signing_key_id:'synthetic-key',status:'ISSUED'};
  await assert.rejects(async()=>await sourceClient.from('operational_entity_native_challenges').insert({...issued,status:'VERIFIED'}),/SCOPED_RPC_ONLY_WRITE_DENIED/);
  await sourceClient.from('operational_entity_native_challenges').insert(issued);
  await sourceClient.from('operational_entity_native_challenges').update({status:'EXPIRED',consumed_at:new Date().toISOString()}).eq('challenge_id',challenge);
  assert.equal((await db.query('select status from public.operational_entity_native_challenges where challenge_id=$1',[challenge])).rows[0].status,'EXPIRED');
 }finally{
  await db.query('delete from public.operational_entity_native_challenges where challenge_id=$1',[challenge]);
  await db.query('delete from public.operational_entity_manifests where manifest_id=$1',[manifest]);
  await db.query('delete from public.operational_entity_native_credentials where credential_id=any($1::uuid[])',[[ancestor,pending]]);
 }
});

test('actual pinned product limiter executes and persists, while null/foreign bindings have zero effects',async()=>{
 const args={p_tenant_id:tenant,p_client_id:clientId,p_route_class:'read',p_limit:1,p_window_seconds:60};
 assert.equal((await sourceClient.rpc('consume_public_api_rate_limit_v1',args)).data.allowed,true);
 assert.equal((await sourceClient.rpc('consume_public_api_rate_limit_v1',args)).data.allowed,false);
 for(const bad of [{...args,p_tenant_id:other},{...args,p_tenant_id:null},{...args,p_client_id:null},{...args,p_client_id:foreignClient}])await assert.rejects(sourceClient.rpc('consume_public_api_rate_limit_v1',bad));
 assert.equal((await db.query('select sum(request_count) as n from public.public_api_rate_limit_windows')).rows[0].n,'2');
 await db.query("update public.account_access_approvals set status='REVOKED' where user_id=$1",[owner]);
 try{
  await assert.rejects(sourceClient.rpc('consume_public_api_rate_limit_v1',args),/CURRENT_OWNER_APPROVAL_REQUIRED/);
  await assert.rejects(async()=>await sourceClient.from('operational_entities').insert({enterprise_id:tenant,entity_id:'agent:revoked-owner'}),/CURRENT_OWNER_APPROVAL_REQUIRED/);
 }finally{await db.query("update public.account_access_approvals set status='APPROVED' where user_id=$1",[owner]);}
 await db.query('update public.trust_workspaces set created_by=$1 where id=$2',[randomUUID(),tenant]);
 try{await assert.rejects(sourceClient.rpc('consume_public_api_rate_limit_v1',args),/CURRENT_OWNER_MEMBERSHIP_REQUIRED/);}finally{await db.query('update public.trust_workspaces set created_by=$1 where id=$2',[owner,tenant]);}
 assert.equal((await db.query('select sum(request_count) as n from public.public_api_rate_limit_windows')).rows[0].n,'2');
 assert.equal((await db.query("select count(*) from public.operational_entities where entity_id='agent:revoked-owner'")).rows[0].count,'0');
 const holder=new pg.Client({...config,database});await holder.connect();
 try{
  await holder.query('begin');await holder.query("update public.account_access_approvals set status='REVOKED' where user_id=$1",[owner]);
  const backend=(await login.query('select pg_backend_pid() as pid')).rows[0].pid;
  const pending=sourceClient.rpc('consume_public_api_rate_limit_v1',args);
  let waiting=false;for(let n=0;n<50;n++){waiting=(await system.query("select wait_event_type='Lock' as waiting from pg_stat_activity where pid=$1",[backend])).rows[0]?.waiting===true;if(waiting)break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(waiting,true);await holder.query('commit');await assert.rejects(pending,/CURRENT_OWNER_APPROVAL_REQUIRED/);
  assert.equal((await db.query('select sum(request_count) as n from public.public_api_rate_limit_windows')).rows[0].n,'2');
 }finally{await holder.query('rollback');await holder.end();await db.query("update public.account_access_approvals set status='APPROVED' where user_id=$1",[owner]);}
});
test('direct writes cannot attach foreign graph, subject, client or key-owner resources',async()=>{
 const ownNode=randomUUID(),foreignNode=randomUUID();await db.query('insert into public.evidence_graph_nodes(enterprise_id,node_id) values($1,$2),($3,$4)',[tenant,ownNode,other,foreignNode]);
 for(const [table,row,reason] of [
  ['evidence_graph_edges',{enterprise_id:tenant,from_node_id:ownNode,to_node_id:foreignNode},/ROW_GRAPH_LINK_DENIED/],
  ['evidence_objects',{enterprise_id:tenant,subject_id:foreignEntity},/ROW_SUBJECT_LINK_DENIED/],
  ['public_api_workload_bindings',{tenant_id:tenant,operational_entity_id:entity,client_id:foreignClient,created_by:owner},/ROW_CLIENT_LINK_DENIED/],
  ['api_keys',{tenant_id:tenant,created_by:owner,user_id:randomUUID()},/ROW_KEY_OWNER_DENIED/],
 ])await assert.rejects(async()=>await sourceClient.from(table).insert(row),reason);
 for(const table of ['evidence_graph_edges','evidence_objects','public_api_workload_bindings'])assert.equal((await db.query(`select count(*) from public.${table}`)).rows[0].count,'0');
});
test('resource validation rejects foreign authority, review, transaction, entity and key IDs before any RPC grant',async()=>{
 // Call the same real database boundary helper as its owner to isolate argument validation.
 await system.query('grant execute on function qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb) to qualification31_login');
 try{
  const base={p_tenant_id:tenant,p_client_id:clientId,p_key_id:key,p_agent_id:entity};
  for(const [name,args] of [
   ['revoke_public_api_authority_v1',{...base,p_authority_id:foreignAuthority}],
   ['resolve_public_api_review_v1',{...base,p_review_id:foreignReview}],
   ['create_public_api_review_v1',{...base,p_transaction_id:foreignTx}],
   ['register_native_entity_manifest_v1',{p_enterprise_id:tenant,p_registered_by:owner,p_operational_entity_id:foreignEntity}],
   ['rotate_public_api_key_v1',{p_tenant_id:tenant,p_actor_user_id:owner,p_key_id:foreignKey}],
  ])await assert.rejects(login.query('select qualification31.assert_rpc_scope(row(\'qualification31_login\',$1,$2,$3,clock_timestamp()+interval \'1 hour\')::qualification31.bindings,$4,$5)',[tenant,owner,run,name,args]),/DENIED/);
 }finally{await system.query('revoke execute on function qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb) from qualification31_login');}
 assert.equal((await db.query('select sum(request_count) as n from public.public_api_rate_limit_windows')).rows[0].n,'2');
});
test('actual native-consumption RPC grant cannot activate a foreign pending credential or retire a foreign ancestor',async()=>{
 const source=readFileSync('supabase/migrations/202608080003_native_operational_entity_verification.sql','utf8');
 const definition=source.match(/create or replace function public\.consume_native_entity_challenge_v1\([\s\S]*?end \$\$;/)[0];
 await db.query(definition);
 await db.query('revoke all on function public.consume_native_entity_challenge_v1(uuid,text,uuid,uuid,timestamptz,text,jsonb,jsonb,jsonb,jsonb) from public');
 await db.query("update qualification31.rpcs set expected_signature=format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)),expected_owner=pg_get_userbyid(p.proowner),expected_definition_sha256=encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'),enabled=true from pg_proc p join pg_namespace n on n.oid=p.pronamespace where function_name=p.proname and n.nspname='public' and function_name='consume_native_entity_challenge_v1'");
 await db.query('grant execute on function public.consume_native_entity_challenge_v1(uuid,text,uuid,uuid,timestamptz,text,jsonb,jsonb,jsonb,jsonb) to qualification31_owner');
 const challenge=randomUUID(),manifest=randomUUID(),foreignCredential=randomUUID(),ownPending=randomUUID(),foreignAncestor=randomUUID();
 await db.query('insert into public.operational_entity_native_challenges(enterprise_id,operational_entity_id,challenge_id) values($1,$2,$3)',[tenant,entity,challenge]);
 await db.query('insert into public.operational_entity_manifests(enterprise_id,operational_entity_id,manifest_id) values($1,$2,$3)',[tenant,entity,manifest]);
 await db.query("insert into public.operational_entity_native_credentials(enterprise_id,operational_entity_id,credential_id,state,rotated_from_credential_id) values($1,$2,$3,'PENDING',null),($1,$2,$4,'ACTIVE',null),($5,$6,$7,'PENDING',$4)",[other,foreignEntity,foreignCredential,foreignAncestor,tenant,entity,ownPending]);
 const args={p_enterprise_id:tenant,p_operational_entity_id:entity,p_challenge_id:challenge,p_actor_id:owner,p_submitted_at:new Date().toISOString(),p_attempt_digest:'a'.repeat(64),p_verification:{manifestId:manifest,credentialId:foreignCredential},p_evidence:{},p_replay:{},p_memory:{}};
 await assert.rejects(sourceClient.rpc('consume_native_entity_challenge_v1',args),/SCOPED_RPC_NATIVE_LINK_DENIED/);
 await assert.rejects(sourceClient.rpc('consume_native_entity_challenge_v1',{...args,p_verification:{manifestId:manifest,credentialId:ownPending}}),/SCOPED_RPC_ROTATION_LINK_DENIED/);
 await assert.rejects(async()=>await sourceClient.from('operational_entity_native_credentials').update({rotated_from_credential_id:foreignAncestor}).eq('credential_id',ownPending),/SCOPED_IMMUTABLE_RESOURCE_LINK_DENIED/);
 await assert.rejects(async()=>await sourceClient.from('operational_entity_native_credentials').insert({enterprise_id:tenant,operational_entity_id:entity,credential_id:randomUUID(),rotated_from_credential_id:foreignAncestor,state:'PENDING'}),/ROW_ROTATION_LINK_DENIED/);
 assert.deepEqual((await db.query('select credential_id,state from public.operational_entity_native_credentials order by credential_id')).rows.map(row=>row.state).sort(),['ACTIVE','PENDING','PENDING']);
 assert.equal((await db.query('select count(*) from public.operational_entity_native_verifications')).rows[0].count,'0');
 const ownAncestor=randomUUID();await db.query("insert into public.operational_entity_native_credentials(enterprise_id,operational_entity_id,credential_id,state) values($1,$2,$3,'ACTIVE')",[tenant,entity,ownAncestor]);
 await db.query('update public.operational_entity_native_credentials set rotated_from_credential_id=$1 where credential_id=$2',[ownAncestor,ownPending]);
 const holder=new pg.Client({...config,database});await holder.connect();
 try{
  await holder.query('begin');await holder.query('update public.operational_entity_native_credentials set rotated_from_credential_id=$1 where credential_id=$2',[foreignAncestor,ownPending]);
  const backend=(await login.query('select pg_backend_pid() as pid')).rows[0].pid;
  const pending=sourceClient.rpc('consume_native_entity_challenge_v1',{...args,p_verification:{manifestId:manifest,credentialId:ownPending}});
  let waiting=false;for(let n=0;n<50;n++){waiting=(await system.query("select wait_event_type='Lock' as waiting from pg_stat_activity where pid=$1",[backend])).rows[0]?.waiting===true;if(waiting)break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(waiting,true);await holder.query('commit');
  await assert.rejects(pending,/SCOPED_RPC_ROTATION_LINK_DENIED/);
  assert.equal((await db.query('select state from public.operational_entity_native_credentials where credential_id=$1',[foreignAncestor])).rows[0].state,'ACTIVE');
  assert.equal((await db.query('select count(*) from public.operational_entity_native_verifications')).rows[0].count,'0');
 }finally{await holder.query('rollback');await holder.end();}
});
test('exact function-definition drift, dangerous relation grants, mutable manifest and schema CREATE fail closed',async()=>{
 const command={relation:'operational_entities',action:'select',columns:'*',filters:[],order:[],limit:1};
 await login.query('create temporary table pg_roles (like pg_catalog.pg_roles)');
 await system.query('alter role qualification31_login createdb');
 try{await assert.rejects(invoke(command),/SCOPED_PRIVILEGE_DENIED/);}finally{await system.query('alter role qualification31_login nocreatedb');await login.query('drop table pg_temp.pg_roles');}
 for(const [grant,revoke] of [
  ['grant delete on public.operational_entities to qualification31_owner','revoke delete on public.operational_entities from qualification31_owner'],
  ['grant update on qualification31.bindings to qualification31_owner','revoke update on qualification31.bindings from qualification31_owner'],
  ['grant update(tenant_id) on qualification31.bindings to qualification31_owner','revoke update(tenant_id) on qualification31.bindings from qualification31_owner'],
  ['grant create on schema public to qualification31_login','revoke create on schema public from qualification31_login'],
  ['grant execute on function public.consume_public_api_rate_limit_v1(uuid,uuid,text,integer,integer) to public','revoke execute on function public.consume_public_api_rate_limit_v1(uuid,uuid,text,integer,integer) from public'],
 ]){await db.query(grant);try{await assert.rejects(invoke(command),/PRIVILEGE_DRIFT|DEPENDENCY_DRIFT/);}finally{await db.query(revoke);}}
 await db.query('alter table public.operational_entities add column unexpected_column text');
 try{await assert.rejects(invoke(command),/SCOPED_RELATION_DEPENDENCY_DRIFT/);}finally{await db.query('alter table public.operational_entities drop column unexpected_column');}
 await db.query('drop policy qualification31_bound on public.operational_entities');
 try{await assert.rejects(invoke(command),/SCOPED_POLICY_DEPENDENCY_DRIFT/);}finally{await db.query('create policy qualification31_bound on public.operational_entities as restrictive to qualification31_owner using(enterprise_id=(qualification31.bound()).tenant_id) with check(enterprise_id=(qualification31.bound()).tenant_id)');}
 await db.query("comment on function public.consume_public_api_rate_limit_v1(uuid,uuid,text,integer,integer) is 'comment alone does not alter function body'");
 const definition=(await db.query("select pg_get_functiondef('public.consume_public_api_rate_limit_v1(uuid,uuid,text,integer,integer)'::regprocedure) as definition")).rows[0].definition;
 await db.query(definition.replace('Public API service path required','altered function definition'));
 try{await assert.rejects(invoke(command),/PRIVILEGE_DRIFT|FUNCTION_DEPENDENCY_DRIFT/);}finally{await db.query(definition);}
});
test('actual PostgreSQL C-ordered policy/default catalog produces exact pins without weakening drift checks',async()=>{
 await db.query('create policy "Users catalog regression" on public.operational_entities for select to qualification31_owner using(false); create policy "customer catalog regression" on public.operational_entities for select to qualification31_owner using(false); alter table public.operational_entities add column catalog_default integer default 42');
 try{
  const state=(await db.query("select qualification31.relation_state('operational_entities') as state")).rows[0].state;
  assert.deepEqual(state.policies.map(policy=>policy.name),['Users catalog regression','customer catalog regression']);
  assert.equal(state.columns.find(column=>column.name==='catalog_default').default,'42');
  assert.deepEqual(state.policies[0].roles,['qualification31_owner']);
  const [pin]=prepareRelationPins([{relation_name:'operational_entities',state}],new Set(['operational_entities']),new Set(['operational_entities']));
  assert.deepEqual(pin.expected_state,state);
  await assert.rejects(invoke({relation:'operational_entities',action:'select',columns:'*',filters:[],order:[],limit:1}),/SCOPED_RELATION_DEPENDENCY_DRIFT/);
 }finally{await db.query('drop policy "Users catalog regression" on public.operational_entities; drop policy "customer catalog regression" on public.operational_entities; alter table public.operational_entities drop column catalog_default');}
});


test('reviewed admin capability is pinned without relaxing customer execution privileges',async()=>{
 await system.query('create table auth.users(id uuid primary key,email_confirmed_at timestamptz); create unique index scoped_admin_fixture_user on public.account_access_approvals(user_id)');
 await system.query(readFileSync('security/qualification/staging-admin-approval.sql','utf8'));
 await assert.rejects(invoke({relation:'api_keys',action:'select',columns:'id',limit:1}),/SCOPED_EFFECTIVE_PRIVILEGE_DRIFT/);
 await system.query('begin');
 try {await system.query(readFileSync('security/qualification/pin-staging-admin-capability.sql','utf8'));await system.query('commit');}catch(error){await system.query('rollback');throw error;}
 assert.equal((await invoke({relation:'api_keys',action:'select',columns:'id',limit:1})).error,null);
 const original=(await system.query("select pg_get_functiondef('qualification31.admin_approval(uuid,text,uuid,text,text)'::regprocedure) as definition")).rows[0].definition;
 await system.query(original.replace('declare b','-- unreviewed body edit\ndeclare b'));
 await assert.rejects(invoke({relation:'api_keys',action:'select',columns:'id',limit:1}),/SCOPED_EFFECTIVE_PRIVILEGE_DRIFT/);
 await system.query(original);
 assert.equal((await invoke({relation:'api_keys',action:'select',columns:'id',limit:1})).error,null);
 await system.query('grant execute on function qualification31.bound() to qualification31_login');
 await assert.rejects(invoke({relation:'api_keys',action:'select',columns:'id',limit:1}),/SCOPED_EFFECTIVE_PRIVILEGE_DRIFT/);
 await system.query('revoke execute on function qualification31.bound() from qualification31_login');
 assert.equal((await invoke({relation:'api_keys',action:'select',columns:'id',limit:1})).error,null);
});


test('dashboard NOT IS NULL preserves exact counts and cross-tenant isolation',async()=>{
 await system.query('alter table public.canonical_trust_transactions add column trust_memory_reference text');
 await system.query('update public.canonical_trust_transactions set trust_memory_reference=$1 where transaction_id in ($2,$3)',['memory:fixture',tx,foreignTx]);
 await system.query('insert into public.canonical_trust_transactions(enterprise_id,transaction_id,actor_id,trust_memory_reference) values($1,$2,$3,$4)',[tenant,randomUUID(),clientId,'']);
 const query=()=>sourceClient.from('canonical_trust_transactions').select('transaction_id',{count:'exact',head:true}).not('trust_memory_reference','is',null);
 await assert.rejects(async()=>await query(),/SCOPED_FILTER_OPERATION_DENIED/);
 await system.query('begin');try{await system.query(readFileSync('security/qualification/dashboard-not-null.sql','utf8'));await system.query('commit');}catch(error){await system.query('rollback');throw error;}
 const result=await query();assert.equal(result.error,null);assert.equal(result.data,null);assert.equal(result.count,2,'counts include empty text but exclude NULL and foreign tenant');
 await assert.rejects(invoke({relation:'canonical_trust_transactions',action:'select',columns:'transaction_id',filters:[{op:'not_is',column:'trust_memory_reference',value:'null'}]}),/SCOPED_NOT_DENIED/);
});


test('real credential handler reproduces partial commitment and validates bounded client owner attribution',async()=>{
 const {webcrypto}=await import('node:crypto');const context={enterpriseId:tenant,user:{id:clientId},role:'owner'},target='agent:credential-integration';
 await db.query('insert into public.operational_entities(enterprise_id,entity_id,accountable_owner_id,organization_reference) values($1,$2,$3,$4)',[tenant,target,owner,'tenant:'+tenant]);
 await db.query("update public.api_keys set scopes=array['agents:write'],key_prefix='cs_test_fixture' where client_id=$1",[clientId]);
 const start=bundle.indexOf('create function qualification31.assert_row_scope('),end=bundle.indexOf('\nend $$;',start)+9,definition=bundle.slice(start,end).replace('create function','create or replace function');
 const oldPredicate="  if v->>'accountable_owner_id' is distinct from b.owner_id::text or v->>'approved_by' is not null and v->>'approved_by' is distinct from b.owner_id::text then raise exception 'SCOPED_ROW_OWNER_BINDING_DENIED' using errcode='42501'; end if;";
 const a=definition.indexOf("  if v->>'accountable_owner_id'"),z=definition.indexOf("  if v->>'supersedes_owner_binding_id'",a);
 const replace=async sql=>{await system.query(sql);};
 const pair=await webcrypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']),jwk=await webcrypto.subtle.exportKey('jwk',pair.publicKey),raw={signingKeyId:'integration-key',authorizationReference:'synthetic-integration',publicJwk:{...jwk,alg:'EdDSA',use:'sig',kid:'integration-key'}};
 try{
  await replace(definition.slice(0,a)+oldPredicate+'\n'+definition.slice(z));
  await assert.rejects(registerNativeCredential(context,target,raw),/SCOPED_ROW_OWNER_BINDING_DENIED|Accountable owner binding/);
  assert.equal((await db.query('select count(*) from public.operational_entity_native_credentials where operational_entity_id=$1',[target])).rows[0].count,'1');
  assert.equal((await db.query('select count(*) from public.operational_entity_owner_bindings where operational_entity_id=$1',[target])).rows[0].count,'0');
  await assert.rejects(registerNativeCredential(context,target,raw),error=>error.code==='CREDENTIAL_ROTATION_REQUIRED');
  await sourceClient.from('public_api_agent_bindings').insert({tenant_id:tenant,operational_entity_id:target,client_id:clientId});
  await assert.rejects(issueStoredNativeChallenge(context,target,'https://acceptance.example.test/api/v1'),error=>error.code==='MANIFEST_NOT_FOUND');
  const principal={tenantId:tenant,clientId,createdBy:owner,keyId:key,user:{id:clientId},role:'owner',scopes:['authority:write'],authorityManagementBoundary:{actions:['read_repository'],targetPrefixes:['repository:'],purposes:['deployment_evidence_review'],environments:['staging'],maxTtlSeconds:3600}};
  const contractsBefore=(await db.query('select count(*) from public.trust_contracts')).rows[0].count;
  await assert.rejects(grantExternalAuthority(principal,target,{action:'read_repository',target:'repository:a',purpose:'deployment_evidence_review',environment:'staging',expires_at:new Date(Date.now()+300000).toISOString()},randomUUID()),error=>error.code==='AUTHORITY_GRANT_FORBIDDEN'&&error.status===409);
  assert.equal((await db.query('select count(*) from public.trust_contracts')).rows[0].count,contractsBefore);
  // Exercise the supported application reconciliation, without deleting evidence or creating another agent.
  const orphan=(await db.query('select credential_id from public.operational_entity_native_credentials where operational_entity_id=$1',[target])).rows[0];
  const revoked=await revokeNativeCredential({...context,user:{id:owner}},target,orphan.credential_id,'Synthetic qualification partial registration; process signing key unavailable');assert.equal(revoked.status,'REVOKED');
  assert.equal((await db.query('select state from public.operational_entity_native_credentials where credential_id=$1',[orphan.credential_id])).rows[0].state,'REVOKED');
  await replace(definition);
  const created=await registerNativeCredential(context,target,raw);assert.equal(created.state,'ACTIVE');
  assert.deepEqual((await db.query('select accountable_owner_id,approved_by from public.operational_entity_owner_bindings where operational_entity_id=$1',[target])).rows,[{accountable_owner_id:owner,approved_by:clientId}]);
  assert.equal((await db.query('select count(*) from public.operational_entity_native_replay_events where operational_entity_id=$1',[target])).rows[0].count,'3');
  const manifestId=randomUUID();await db.query("insert into public.operational_entity_manifests(enterprise_id,operational_entity_id,manifest_id,manifest_digest,signing_key_id,status,issued_at,expires_at) values($1,$2,$3,$4,'integration-key','ACTIVE',now(),now()+interval '1 hour')",[tenant,target,manifestId,'b'.repeat(64)]);
  const oldChallenge=" if n='operational_entity_native_challenges' then\n  if v->>'manifest_id' is null or not exists(select 1 from public.operational_entity_manifests m where m.enterprise_id=b.tenant_id and m.operational_entity_id=entity and m.manifest_id::text=v->>'manifest_id')\n   or v->>'credential_id' is null or not exists(select 1 from public.operational_entity_native_credentials cr where cr.enterprise_id=b.tenant_id and cr.operational_entity_id=entity and cr.credential_id::text=v->>'credential_id') then raise exception 'SCOPED_ROW_CHALLENGE_LINK_DENIED' using errcode='42501'; end if;\n end if;\n";
  const chStart=definition.indexOf(" if n='operational_entity_native_challenges'"),chEnd=definition.indexOf(" if n='operational_entity_owner_bindings'",chStart);
  await replace(definition.slice(0,chStart)+oldChallenge+definition.slice(chEnd));
  await assert.rejects(issueStoredNativeChallenge(context,target,'https://acceptance.example.test/api/v1'),/SCOPED_ROW_CHALLENGE_LINK_DENIED/);
  assert.equal((await db.query('select count(*) from public.operational_entity_native_challenges where operational_entity_id=$1',[target])).rows[0].count,'0');
  await replace(definition);const issued=await issueStoredNativeChallenge(context,target,'https://acceptance.example.test/api/v1');assert.equal(issued.status,'ISSUED');
  const attempt={enterprise_id:tenant,operational_entity_id:target,challenge_id:randomUUID(),manifest_digest:'b'.repeat(64),signing_key_id:'integration-key',status:'ISSUED'};
  for(const delta of [{manifest_digest:'c'.repeat(64)},{signing_key_id:'foreign-key'},{operational_entity_id:foreignEntity}])await assert.rejects(async()=>await sourceClient.from('operational_entity_native_challenges').insert({...attempt,...delta}),/SCOPED_ROW_/);
  await db.query("update public.operational_entity_manifests set status='REVOKED' where manifest_id=$1",[manifestId]);await assert.rejects(async()=>await sourceClient.from('operational_entity_native_challenges').insert(attempt),/SCOPED_ROW_CHALLENGE_LINK_DENIED/);
  await db.query("update public.operational_entity_manifests set status='ACTIVE',expires_at=now()-interval '1 second' where manifest_id=$1",[manifestId]);await assert.rejects(async()=>await sourceClient.from('operational_entity_native_challenges').insert(attempt),/SCOPED_ROW_CHALLENGE_LINK_DENIED/);
  await db.query("update public.operational_entity_manifests set expires_at=now()+interval '1 hour' where manifest_id=$1",[manifestId]);
  for(const update of ["expires_at=now()-interval '1 second'","revoked_at=now()","state='REVOKED'"]){
   await db.query("update public.operational_entity_native_credentials set state='ACTIVE',revoked_at=null,expires_at=null where credential_id=$1",[created.credentialId]);await db.query('update public.operational_entity_native_credentials set '+update+' where credential_id=$1',[created.credentialId]);await assert.rejects(async()=>await sourceClient.from('operational_entity_native_challenges').insert(attempt),/SCOPED_ROW_CHALLENGE_LINK_DENIED/);
  }

  const input={enterprise_id:tenant,operational_entity_id:target,accountable_owner_id:owner,organization_id:'tenant:'+tenant,approved_by:clientId},check=async row=>await sourceClient.from('operational_entity_owner_bindings').insert(row);
  for(const fields of [{accountable_owner_id:randomUUID()},{organization_id:'tenant:foreign'},{approved_by:foreignClient},{operational_entity_id:foreignEntity}])await assert.rejects(check({...input,...fields}),/SCOPED_ROW_/);
  for(const update of ["scopes=array['trust:read']","expires_at=now()-interval '1 second'","key_prefix='cs_live_fixture'","key_prefix='csXtestYfixture'","status='revoked'","revoked_at=now()"]){
   await db.query("update public.api_keys set scopes=array['agents:write'],expires_at=null,key_prefix='cs_test_fixture',status='active',revoked_at=null where client_id=$1",[clientId]);await db.query('update public.api_keys set '+update+' where client_id=$1',[clientId]);await assert.rejects(check(input),/SCOPED_ROW_OWNER_BINDING_DENIED/);
  }
 }finally{await replace(definition);await db.query("update public.api_keys set scopes=array['agents:write'],expires_at=null,key_prefix='cs_test_fixture',status='active',revoked_at=null where client_id=$1",[clientId]);}
});
