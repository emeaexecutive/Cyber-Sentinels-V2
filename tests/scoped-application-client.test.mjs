import test from 'node:test';
import assert from 'node:assert/strict';
import {X509Certificate} from 'node:crypto';
import {SUPABASE_DATABASE_ROOT_CA} from '../lib/qualification/supabase-root-ca.ts';
import {scopedApplicationBinding,createScopedApplicationPort,scopedDatabaseFailureMetadata} from '../lib/qualification/scoped-application-client.ts';
import {compareCatalogNames,prepareRelationPins} from '../security/qualification/catalog-pins.mjs';
const env={QUALIFICATION_SCOPED_APPLICATION:'true',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk',CYBER_SENTINELS_ENVIRONMENT:'staging',CONTROL_PLANE_STAGING_QUALIFICATION:'true',CYBER_SENTINELS_PUBLIC_ORIGIN:'https://cyber-sentinels-pr58-acceptance.vercel.app',NEXT_PUBLIC_SUPABASE_URL:'https://agpyhygpfmppjkxwcpac.supabase.co',QUALIFICATION_TENANT_ID:'12345678-1234-4234-8234-123456789012',QUALIFICATION_OWNER_ID:'22345678-1234-4234-8234-123456789012',QUALIFICATION_RUN_ID:'qualification:actual-run-01',QUALIFICATION_APPLICATION_DATABASE_URL:'postgresql://qualification31_login:synthetic@db.agpyhygpfmppjkxwcpac.supabase.co/postgres'};

test('database failure diagnostics distinguish fixed denials and TLS errors without exposing credentials',()=>{
 assert.deepEqual(scopedDatabaseFailureMetadata({code:'42501',message:'SCOPED_EFFECTIVE_PRIVILEGE_DRIFT'}),{code:'42501',reason:'SCOPED_EFFECTIVE_PRIVILEGE_DRIFT'});
 assert.deepEqual(scopedDatabaseFailureMetadata({code:'CERT_HAS_EXPIRED',message:'synthetic credential-shaped upstream detail'}),{code:'CERT_HAS_EXPIRED',reason:'UNAVAILABLE'});
 const unknown={code:'SYNTHETIC_SENSITIVE_CODE_NOT_ALLOWED',message:'postgresql://synthetic-private-material@example.test'};
 assert.deepEqual(scopedDatabaseFailureMetadata(unknown),{code:'SCOPED_DATABASE_UNAVAILABLE',reason:'UNAVAILABLE'});
 assert.equal(JSON.stringify(scopedDatabaseFailureMetadata(unknown)).includes('synthetic-private'),false);
});

test('qualification database trust uses the official independently verified Supabase root',()=>{
 const certificate=new X509Certificate(SUPABASE_DATABASE_ROOT_CA);
 assert.equal(certificate.ca,true);
 assert.equal(certificate.fingerprint256.replaceAll(':','').toLowerCase(),'807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa');
});
test('scoped application requires exact isolated Preview, tenant, owner and dedicated login',()=>{
 assert.equal(scopedApplicationBinding({}),null);assert.equal(scopedApplicationBinding(env).tenant,env.QUALIFICATION_TENANT_ID);
 for(const flag of [undefined,'false'])assert.throws(()=>scopedApplicationBinding({...env,QUALIFICATION_SCOPED_APPLICATION:flag}),/SCOPED_APPLICATION_REQUIRED/);
 for(const change of [{VERCEL_ENV:'production'},{SUPABASE_SERVICE_ROLE_KEY:'forbidden'},{SUPABASE_SECRET_KEY:'forbidden'},{SUPABASE_ACCESS_TOKEN:'forbidden'},{NEXT_PUBLIC_SUPABASE_URL:'https://production.supabase.co'},{QUALIFICATION_OWNER_ID:'arbitrary'},{QUALIFICATION_APPLICATION_DATABASE_URL:env.QUALIFICATION_APPLICATION_DATABASE_URL.replace('qualification31_login','postgres')},{QUALIFICATION_APPLICATION_DATABASE_URL:env.QUALIFICATION_APPLICATION_DATABASE_URL+'?sslmode=disable'}])assert.throws(()=>scopedApplicationBinding({...env,...change}));
});
test('actual source query shapes are bounded and execute once without fabricating database data',async()=>{
 const calls=[];const data={entity_id:'actual-database-row'};const client=createScopedApplicationPort(async command=>{calls.push(command);return {data,error:null};});
 const query=client.from('operational_entities').select('entity_id,lifecycle_state').eq('enterprise_id',env.QUALIFICATION_TENANT_ID).eq('entity_id','agent:one').order('created_at',{ascending:false}).limit(1).maybeSingle();
 assert.equal((await query).data,data);await query;assert.equal(calls.length,1);assert.equal(calls[0].single,'optional');assert.equal(calls[0].limit,1);assert.throws(()=>query.eq('enterprise_id','changed'));
 await client.rpc('consume_public_api_rate_limit_v1',{p_tenant_id:env.QUALIFICATION_TENANT_ID});assert.equal(calls[1].rpc,'consume_public_api_rate_limit_v1');
 assert.equal(client.auth,undefined);assert.equal(client.schema,undefined);
});
test('SQL fragments, arbitrary joins, unbounded payload shapes and unsupported upsert fail before transport',async()=>{
 let calls=0;const client=createScopedApplicationPort(async()=>{calls++;throw Error('unreachable');});
 for(const attempt of [()=>client.from('api_keys;drop table api_keys'),()=>client.from('api_keys').select('*,auth.users(*)'),()=>client.from('api_keys').eq('id OR true','value'),()=>client.from('api_keys').limit(502),()=>client.from('api_keys').or('id.eq.a),true.eq.true'),()=>client.from('api_keys').upsert({id:'a'},{onConflict:'id',ignoreDuplicates:true}),()=>client.rpc('arbitrary.sql()',{})])assert.throws(attempt);
 assert.equal(calls,0);
});
test('catalog pins preserve database defaults and resolved policy roles with PostgreSQL C ordering',()=>{
 const policy=name=>({name,command:'r',permissive:true,roles:['authenticated'],using:'true',check:null});
 const state={name:'example',owner:'postgres',kind:'r',rls:true,forceRls:false,options:null,columns:[{name:'id',type:'integer',notNull:true,default:'42'}],policies:[policy('Users read'),policy('customer read')],triggers:null};
 assert.deepEqual(['customer read','Users read'].sort(compareCatalogNames),['Users read','customer read']);
 const pins=prepareRelationPins([{relation_name:'example',state}],new Set(),new Set(['example']));
 assert.deepEqual(pins[0].expected_state,state);
 assert.deepEqual(prepareRelationPins([{relation_name:'example',state}],new Set(['example']),new Set(['example']))[0].expected_state,{...state,forceRls:true});
});
test('incomplete catalog defaults, numeric role OIDs and locale-reordered policies fail closed',()=>{
 const base={name:'example',owner:'postgres',kind:'r',rls:true,forceRls:false,options:null,columns:[{name:'id',type:'integer',notNull:true,default:null}],policies:[{name:'Users',command:'r',permissive:true,roles:['authenticated'],using:'true',check:null},{name:'customer',command:'r',permissive:true,roles:['authenticated'],using:'true',check:null}],triggers:null};
 for(const modify of [state=>delete state.columns[0].default,state=>state.policies[0].roles=[16485],state=>state.policies.reverse()]){const state=structuredClone(base);modify(state);assert.throws(()=>prepareRelationPins([{relation_name:'example',state}],new Set(),new Set(['example'])),/CANONICAL_/);}
});


test('consent keyset cursor permits only its fixed timestamp and UUID shape',async()=>{
 const calls=[];const client=createScopedApplicationPort(async command=>{calls.push(command);return {data:[],error:null};});
 const at='2026-11-29T10:00:00.000Z',id='11111111-1111-4111-8111-111111111111';
 await client.from('consent_receipts').or(`occurred_at.lt.${at},and(occurred_at.eq.${at},receipt_id.lt.${id})`);
 assert.deepEqual(calls[0].filters,[{op:'consent_cursor',occurredAt:at,receiptId:id}]);
 for(const bad of [at.replace('10:','99:'),at+"');drop table api_keys;--"]){assert.throws(()=>client.from('consent_receipts').or(`occurred_at.lt.${bad},and(occurred_at.eq.${bad},receipt_id.lt.${id})`));}
 assert.throws(()=>client.from('consent_receipts').or(`occurred_at.lt.${at},and(occurred_at.eq.2025-01-01T00:00:00.000Z,receipt_id.lt.${id})`));
 assert.throws(()=>client.from('api_keys').or(`occurred_at.lt.${at},and(occurred_at.eq.${at},receipt_id.lt.${id})`));
 assert.equal(calls.length,1);
});

test('Back Office returns type assertion preserves bounded command and executes once',async()=>{
 const calls=[];const rows=[{id:'one'}];const client=createScopedApplicationPort(async command=>{calls.push(command);return {data:rows,error:null};});
 const query=client.from('waitlist').select('*',{count:'exact'}).order('created_at',{ascending:false}).limit(8).returns();
 assert.equal((await query).data,rows);await query;assert.equal(calls.length,1);assert.equal(calls[0].limit,8);
 assert.equal(calls[0].relation,'waitlist');assert.equal(calls[0].columns,'*');assert.throws(()=>client.from('waitlist').limit(1000));
});


test('dashboard not-null filtering accepts only the fixed operator and null value',async()=>{
 const calls=[];const db=createScopedApplicationPort(async command=>{calls.push(command);return {data:[],error:null};});
 await db.from('canonical_trust_transactions').select('transaction_id',{count:'exact',head:true}).not('trust_memory_reference','is',null);
 assert.deepEqual(calls[0].filters,[{op:'not_is',column:'trust_memory_reference',value:null}]);
 for(const [op,value] of [['eq',null],['is',false],['is','null']])assert.throws(()=>db.from('canonical_trust_transactions').not('trust_memory_reference',op,value));
 assert.throws(()=>db.from('canonical_trust_transactions').not('bad);select 1','is',null));assert.equal(calls.length,1);
});
