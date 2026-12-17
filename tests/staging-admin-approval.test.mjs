import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

test('Staging administrator capability is pinned, expiring, audited and inaccessible to customers',async t=>{
 const db=new PGlite();t.after(()=>db.close());const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
 await db.exec(await read('tests/fixtures/account-approval-boundary.sql'));
 await db.exec('alter table auth.users add column email_confirmed_at timestamptz; create schema qualification31; create role qualification31_login login nosuperuser nobypassrls; grant usage on schema qualification31 to qualification31_login');
 for(const name of ['202610040002_account_access_approval','20261010110000_employment_access_governance_hardening','20261012084456_audited_account_approval_transition'])await db.exec(await read('supabase/migrations/'+name+'.sql'));
 await db.exec(await read('security/qualification/staging-admin-approval.sql'));
 const actor='11111111-1111-4111-8111-111111111111',target='22222222-2222-4222-8222-222222222222',foreign='33333333-3333-4333-8333-333333333333';
 await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()),($3,$4,now()),($5,$6,now())',[actor,'admin@example.test',target,'synthetic@example.test',foreign,'foreign@example.test']);
 await db.query("insert into qualification31.admin_approval_bindings values(session_user,$1,$2,now()+interval '1 hour')",[actor,target]);
 const call=(a,op,t=null,s=null,r=null)=>db.query('select qualification31.admin_approval($1,$2,$3,$4,$5) as result',[a,op,t,s,r]);
 const rows=(await call(actor,'read')).rows[0].result;assert.equal(rows.data.length,1);assert.equal(rows.data[0].user_id,target);assert.equal(rows.data[0].status,'PENDING');
 for(const args of [[target,'read'],[foreign,'read'],[actor,'transition',foreign,'APPROVED','no'],[actor,'transition',actor,'APPROVED','self'],[actor,'transition',target,'APPROVED',' '],[actor,'transition',target,'APPROVED','x'.repeat(1001)],[actor,'other']])await assert.rejects(call(...args));
 await call(actor,'transition',target,'APPROVED','Authorized local test');
 assert.equal((await call(actor,'read')).rows[0].result.data[0].status,'APPROVED');
 const events=(await db.query("select actor_user_id,reason from public.account_access_approval_events where user_id=$1 and event_type='ACCESS_APPROVED'",[target])).rows;assert.equal(events.length,1);assert.equal(events[0].actor_user_id,actor);
 await call(actor,'transition',target,'APPROVED','Idempotent local retry');assert.equal((await db.query("select count(*)::int n from public.account_access_approval_events where user_id=$1 and event_type='ACCESS_APPROVED'",[target])).rows[0].n,1);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(call(actor,'read'),/permission denied/);await db.exec('reset role');}
 await db.exec("update qualification31.admin_approval_bindings set login_role='qualification31_login'; set session authorization qualification31_login");
 assert.equal((await call(actor,'read')).rows[0].result.data[0].user_id,target);
 await assert.rejects(db.query("update public.account_access_approvals set status='APPROVED'"),/permission denied/);
 await assert.rejects(db.query("select public.set_account_access_status($1,'APPROVED',$2,'forged bypass')",[foreign,actor]),/permission denied/);
 await db.exec('set session authorization postgres');
 await db.exec("update qualification31.admin_approval_bindings set expires_at=now()-interval '1 second'");await assert.rejects(call(actor,'read'));
 const source=await read('lib/qualification/staging-admin-approval.ts');assert.ok(source.indexOf('requireAdminPageAccess(await createClient()')<source.indexOf('await client.connect()'));assert.match(source,/\[admin.id,operation/);assert.doesNotMatch(source,/serviceRoleKey|rejectUnauthorized:false/);
});
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
const require=createRequire(import.meta.url);
async function adminHarness(denied=false){
 const source=await readFile(new URL('../lib/qualification/staging-admin-approval.ts',import.meta.url),'utf8');const calls=[];let connections=0;
 const exports={};const context={exports,process:{env:{}},require:(name)=>{
 if(name==='server-only')return {};
 if(name==='pg')return {Client:class {constructor(options){assert.equal(options.ssl.rejectUnauthorized,true);}async connect(){connections++;}async end(){}async query(sql,args){calls.push({sql,args});return {rows:[{result:{data:[],events:[],error:null}}]};}}};
 if(name.includes('isAdmin'))return {requireAdminPageAccess:async()=>{if(denied)throw Error('ADMIN_DENIED');return {id:'verified-session-actor'};}};
 if(name.includes('supabase/server'))return {createClient:async()=>({})};
 if(name.includes('scoped-application-client'))return {scopedApplicationBinding:()=>({url:'postgres://synthetic'})};
 if(name.includes('supabase-root-ca'))return {SUPABASE_DATABASE_ROOT_CA:'fixture'};
 return require(name);
 }};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
 return {call:exports.stagingAdminApproval,calls,connections:()=>connections};
}
test('unauthorized admin request never opens the restricted database connection',async()=>{const h=await adminHarness(true);await assert.rejects(h.call('read'),/ADMIN_DENIED/);assert.equal(h.connections(),0);assert.equal(h.calls.length,0);});
test('admin database actor is taken from the verified session and commands remain parameterized',async()=>{const h=await adminHarness();await h.call('transition',{userId:'synthetic-target',status:'APPROVED',reason:'reviewed',actorId:'forged'});assert.equal(h.calls.length,1);assert.equal(h.calls[0].args[0],'verified-session-actor');assert.equal(h.calls[0].args[2],'synthetic-target');assert.match(h.calls[0].sql,/\$1::uuid/);assert.doesNotMatch(h.calls[0].sql,/forged|reviewed|synthetic-target/);});
