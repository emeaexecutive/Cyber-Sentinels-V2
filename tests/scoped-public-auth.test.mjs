import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {writeAuthCookieChunks} from '../lib/supabase/auth-cookie-chunks.ts';
import {singleAttemptAuthFetch} from '../lib/auth/protected-auth-transport.ts';
import {NextResponse} from 'next/server.js';
import * as recovery from '../lib/auth/password-recovery.ts';
import * as protection from '../lib/bot-protection.ts';
import {createProtectedAuthHandler} from '../lib/auth/protected-auth.ts';
import {scopedApplicationBinding} from '../lib/qualification/scoped-application-client.ts';
const env={QUALIFICATION_SCOPED_APPLICATION:'true',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk',CYBER_SENTINELS_ENVIRONMENT:'staging',CONTROL_PLANE_STAGING_QUALIFICATION:'true',CYBER_SENTINELS_PUBLIC_ORIGIN:'https://cyber-sentinels-pr58-acceptance.vercel.app',NEXT_PUBLIC_SUPABASE_URL:'https://agpyhygpfmppjkxwcpac.supabase.co',QUALIFICATION_TENANT_ID:'12345678-1234-4234-8234-123456789012',QUALIFICATION_OWNER_ID:'22345678-1234-4234-8234-123456789012',QUALIFICATION_RUN_ID:'qualification:actual-run-01',QUALIFICATION_APPLICATION_DATABASE_URL:'postgresql://qualification31_login:synthetic@db.agpyhygpfmppjkxwcpac.supabase.co/postgres'};
function load(file,mocks){const js=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const mod={exports:{}};new Function('require','module','exports',js)(id=>{assert.ok(id in mocks,'Unexpected dependency '+id);return mocks[id];},mod,mod.exports);return mod.exports;}
function setEnv(){const before={...process.env};Object.assign(process.env,env);delete process.env.SUPABASE_SERVICE_ROLE_KEY;delete process.env.SUPABASE_SECRET_KEY;delete process.env.SUPABASE_ACCESS_TOKEN;return()=>{for(const k of Object.keys(process.env))if(!(k in before))delete process.env[k];Object.assign(process.env,before);};}

test('normal public Auth receives unconsumed token for all operations; only actual Auth acceptance succeeds',async()=>{
 const restore=setEnv(),oldFetch=globalThis.fetch;try{
  globalThis.fetch=async()=>assert.fail('local Siteverify must not consume qualification token');
  const calls=[];let authError=null;
  const auth=Object.fromEntries(['signInWithPassword','signUp','resend','signInWithOtp'].map(name=>[name,async input=>{calls.push({name,input});return {error:authError,data:{session:null}};}]));
  const {POST}=load('app/api/auth/submit/route.ts',{'@/lib/auth/protected-auth':{createProtectedAuthHandler},'@/lib/supabase/protected-auth':{createProtectedAuthClient:async()=>({auth})}});
  let ip=20;const request=(operation,changes={},origin=env.CYBER_SENTINELS_PUBLIC_ORIGIN)=>new Request(env.CYBER_SENTINELS_PUBLIC_ORIGIN+'/api/auth/submit',{method:'POST',headers:{origin,'content-type':'application/json','x-vercel-forwarded-for':`198.51.100.${ip++}`},body:JSON.stringify({operation,email:'synthetic@example.test',password:'Synthetic-Password-123!',turnstileToken:'unconsumed-one-use-token',...changes})});
  for(const operation of ['password','signup','resend','magic-link'])assert.equal((await POST(request(operation))).status,200);
  assert.deepEqual(calls.map(c=>c.name),['signInWithPassword','signUp','resend','signInWithOtp']);for(const call of calls)assert.equal(call.input.options.captchaToken,'unconsumed-one-use-token');assert.equal(calls[3].input.options.shouldCreateUser,false);
  authError={code:'captcha_failed',message:'provider rejected'};assert.equal((await POST(request('signup'))).status,400);
  const count=calls.length;
  for(const [operation,changes,origin] of [['signup',{turnstileToken:''}],['signup',{turnstileToken:'bad token'}],['signup',{password:'weak'}],['invalid',{}],['signup',{},'https://evil.example']])assert.notEqual((await POST(request(operation,changes,origin))).status,200);
  assert.equal(calls.length,count);
  process.env.QUALIFICATION_OWNER_ID='invalid';assert.equal((await POST(request('signup'))).status,503);assert.equal(calls.length,count);
 }finally{restore();globalThis.fetch=oldFetch;}
});

test('strict scoped client uses public key and normal SSR cookies without invoking service credentials',async()=>{
 const restore=setEnv();try{
  let capture;const jar={getAll:()=>[{name:'existing-cookie',value:'value'}],set:(...args)=>capture.cookie=args};
  const {createProtectedAuthClient}=load('lib/supabase/protected-auth.ts',{'./auth-cookie-chunks':{writeAuthCookieChunks},'../auth/protected-auth-transport':{singleAttemptAuthFetch},'server-only':{},'@supabase/ssr':{createServerClient:(url,key,options)=>{capture={url,key,options};return {auth:{}};}},'next/headers':{cookies:async()=>jar},'@/lib/env.server':{getServiceRoleEnv:()=>assert.fail('admin credential forbidden')},'@/lib/env':{getPublicSupabaseEnv:()=>({supabaseUrl:env.NEXT_PUBLIC_SUPABASE_URL,supabaseAnonKey:'public-anon-key'})},'../qualification/scoped-application-client':{scopedApplicationBinding}});
  await createProtectedAuthClient({onResponse:()=>{}});assert.equal(typeof capture.options.global.fetch,'function');assert.equal(capture.key,'public-anon-key');assert.equal(capture.url,env.NEXT_PUBLIC_SUPABASE_URL);assert.deepEqual(capture.options.cookies.getAll(),jar.getAll());capture.options.cookies.setAll([{name:'auth-cookie',value:'actual-session',options:{httpOnly:true}}]);assert.equal(capture.cookie[0],'auth-cookie');
  process.env.SUPABASE_SERVICE_ROLE_KEY='forbidden';await assert.rejects(createProtectedAuthClient(),/BINDING_DENIED/);
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;delete process.env.QUALIFICATION_SCOPED_APPLICATION;
  await assert.rejects(createProtectedAuthClient(),/SCOPED_APPLICATION_REQUIRED/);
 }finally{restore();}
});

test('scoped Auth failures expose correlated safe diagnostics without credentials or provider messages',async()=>{
 const restore=setEnv(), oldInfo=console.info, oldFetch=globalThis.fetch, logs=[];
 console.info=(...args)=>logs.push(args);
 try{
  globalThis.fetch=async()=>assert.fail('native CAPTCHA token must not be redeemed locally');
  const request=()=>new Request(env.CYBER_SENTINELS_PUBLIC_ORIGIN+'/api/auth/submit',{method:'POST',headers:{origin:env.CYBER_SENTINELS_PUBLIC_ORIGIN,'content-type':'application/json','x-vercel-forwarded-for':'198.51.100.199'},body:JSON.stringify({operation:'signup',email:'private-email@example.test',password:'private-password-123!',turnstileToken:'private-unconsumed-token'})});
  const rejected=await createProtectedAuthHandler(async()=>({error:{code:'captcha_failed',status:422,message:'private provider details'}}))(request());
  const body=await rejected.json();
  assert.equal(rejected.status,400);assert.equal(body.error.code,'captcha_failed');
  assert.match(body.correlationId,/^[0-9a-f-]{36}$/);assert.equal(rejected.headers.get('x-correlation-id'),body.correlationId);
  assert.ok(logs.some(([,entry])=>entry.correlationId===body.correlationId&&entry.stage==='native_captcha_auth'&&entry.providerCode==='captcha_failed'&&entry.providerStatus===422));
  const unavailable=await createProtectedAuthHandler(async()=>{throw new Error('private transport details');})(request());
  assert.equal(unavailable.status,503);assert.ok((await unavailable.json()).correlationId);
  process.env.QUALIFICATION_OWNER_ID='invalid';
  const misconfigured=await createProtectedAuthHandler(async()=>assert.fail('must not execute'))(request());
  assert.equal(misconfigured.status,503);assert.equal((await misconfigured.json()).error.code,'auth_configuration_unavailable');
  assert.ok(logs.some(([,entry])=>entry.stage==='configuration'&&entry.reason==='SCOPED_APPLICATION_BINDING_DENIED'));
  const output=JSON.stringify({logs,body});for(const value of ['private-email','private-password','private-unconsumed-token','private provider details','private transport details'])assert.ok(!output.includes(value));
 }finally{restore();console.info=oldInfo;globalThis.fetch=oldFetch;}
});


test('scoped password recovery forwards one-use CAPTCHA to actual public Auth call without local verification',async()=>{
 const restore=setEnv();try{
  const calls=[];let error=null;
  const {POST}=load('app/api/auth/password-reset/request/route.ts',{'@/lib/qualification/scoped-application-client':{scopedApplicationBinding},'next/server':{NextResponse},'@/lib/auth/password-recovery':recovery,'@/lib/bot-protection':{...protection,verifyTurnstileToken:async()=>assert.fail('double consumption')},'@/lib/operational-monitoring':{captureOperationalIssue(){}},'@/lib/supabase/protected-auth':{createProtectedAuthClient:async()=>({auth:{resetPasswordForEmail:async(email,options)=>{calls.push({email,options});return {error};}}})}});
  let ip=110;const request=(token='original-token')=>new Request(env.CYBER_SENTINELS_PUBLIC_ORIGIN+'/api/auth/password-reset/request',{method:'POST',headers:{origin:env.CYBER_SENTINELS_PUBLIC_ORIGIN,'content-type':'application/json','x-vercel-forwarded-for':`198.51.100.${ip++}`},body:JSON.stringify({email:'synthetic@example.test',turnstileToken:token})});
  assert.equal((await POST(request())).status,200);assert.equal(calls[0].options.captchaToken,'original-token');
  error={code:'captcha_failed'};assert.equal((await POST(request())).status,502);assert.equal((await POST(request(''))).status,400);assert.equal(calls.length,2);
  process.env.QUALIFICATION_OWNER_ID='invalid';assert.equal((await POST(request())).status,503);assert.equal(calls.length,2);
 }finally{restore();}
});


test('provider replay after timeout is an uncertain outcome, never an automatic second signup', async () => {
 const restore=setEnv(), oldInfo=console.info, logs=[]; console.info=(...args)=>logs.push(args);
 try {
  for(const [providerAttemptCount, code, status, expectedCode] of [[2,'captcha_failed',400,'auth_outcome_unknown'],[null,'request_timeout',504,'auth_outcome_unknown'],[1,'unexpected_failure',500,'auth_service_unavailable']]) {
   let calls=0;
   const POST=createProtectedAuthHandler(async()=>{calls++;return {error:{code,status,message:'private SMTP response'},providerAttemptCount};});
   const request=new Request(env.CYBER_SENTINELS_PUBLIC_ORIGIN+'/api/auth/submit',{method:'POST',headers:{origin:env.CYBER_SENTINELS_PUBLIC_ORIGIN,'content-type':'application/json','x-vercel-forwarded-for':'198.51.100.198'},body:JSON.stringify({operation:'signup',email:'synthetic@example.test',password:'Synthetic-Password-123!',turnstileToken:'single-use-token'})});
   const response=await POST(request), body=await response.json();
   assert.equal(response.status,503); assert.equal(body.error.code,expectedCode); assert.equal(calls,1);
   assert.equal(JSON.stringify(body).includes('SMTP'),false);
  }
  assert.ok(logs.some(([,entry])=>entry.providerCode==='captcha_failed'&&entry.providerAttemptCount===2));
 } finally {restore();console.info=oldInfo;}
});

test('Auth transport observes bounded gateway count and never retries an error response or thrown fetch', async () => {
 for(const value of ['2',null,'0','9999','private-response']) {
  let calls=0,diagnostics;
  const request=new Request('https://example.test/auth/v1/signup',{method:'POST',body:'synthetic'});
  const fetcher=singleAttemptAuthFetch(d=>{diagnostics=d;},async(input)=>{calls++;assert.equal(input,request);return new Response('{}',{status:504,headers:value?{'x-envoy-attempt-count':value}:{}});});
  assert.equal((await fetcher(request)).status,504);assert.equal(calls,1);
  assert.equal(diagnostics.providerAttemptCount,value==='2'?2:null);
 }
 let calls=0;
 await assert.rejects(singleAttemptAuthFetch(()=>assert.fail(),async()=>{calls++;throw new Error('transport failed');})('https://example.test'),/transport failed/);
 assert.equal(calls,1);
});
