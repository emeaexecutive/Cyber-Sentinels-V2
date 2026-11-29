// Actual PostgreSQL boundary tests. Fixtures are test schemas, never hosted acceptance.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import {createScopedApplicationPort} from '../lib/qualification/scoped-application-client.ts';
import {prepareRelationPins} from '../security/qualification/catalog-pins.mjs';
const port=Number(process.env.NATIVE_CURRENT_PG_PORT??55643);
assert.ok(port===55643||(port===5432&&process.env.CI==='true'));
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
  await db.query(`create table public.${name}(${[...cols].map(([column,type])=>`${column} ${type}`).join(',')})`);
 }
 await db.query('alter table public.operational_entity_manifests add column manifest_id uuid; alter table public.operational_entity_native_credentials add column credential_id uuid,add column rotated_from_credential_id uuid,add column state text,add column updated_at timestamptz');
 await db.query('alter table public.operational_entity_native_challenges add column manifest_id uuid,add column credential_id uuid,add column consumed_at timestamptz');
 await db.query('alter table public.evidence_graph_nodes add column node_id uuid; alter table public.evidence_objects add column evidence_id uuid; alter table public.native_entity_identity_evidence add column revocation_reason text');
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
  const issued={enterprise_id:tenant,operational_entity_id:entity,challenge_id:challenge,manifest_id:manifest,credential_id:ancestor,status:'ISSUED'};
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
