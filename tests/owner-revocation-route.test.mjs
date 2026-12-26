import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateKeyPairSync } from 'node:crypto';
import { signAuthorityReceipt } from '../lib/trust-receipts/authority-signature.ts';
const root=path.resolve(import.meta.dirname,'..');
const tmp=await mkdtemp(path.join(tmpdir(),'owner-revocation-route-'));
const contextSource=`export class IdentityApiError extends Error {constructor(message,status,code){super(message);this.status=status;this.code=code;}}
export async function resolveIdentityEnterprise(request,roles){globalThis.ownerHarness.roles=roles;const h=globalThis.ownerHarness;if(!h.user)throw new IdentityApiError('required',401,'AUTHENTICATION_REQUIRED');if(!roles.includes(h.role))throw new IdentityApiError('denied',403,'ENTERPRISE_ROLE_DENIED');if(request.headers.get('x-enterprise-id')!==h.tenant)throw new IdentityApiError('denied',403,'ENTERPRISE_ACCESS_DENIED');return {enterpriseId:h.tenant,user:{id:h.user},role:h.role};}`;
const nativeSource=`export class NativeVerificationServerError extends Error {constructor(message,code,status=400){super(message);this.code=code;this.status=status;}}
export async function loadNativeVerification(context,entity){const h=globalThis.ownerHarness;if(entity!==h.entity)throw new NativeVerificationServerError('missing','ENTITY_NOT_FOUND',404);return {credentials:[h.credential],replay:h.events};}
export async function revokeNativeCredential(context,entity,id,reason){const h=globalThis.ownerHarness;h.writes++;h.credential={...h.credential,state:'REVOKED',revoked_at:'2026-12-26T10:00:00Z'};if(h.uncertain)throw new Error('lost result');return {canonicalReevaluation:h.reevaluation};}`;
const stubs={
 'next/server':`export const NextResponse={json:(body,init)=>new Response(JSON.stringify(body),{...init,headers:{'content-type':'application/json',...init?.headers}})};`,
 '@/lib/identity-signals/enterprise-context':contextSource,
 '@/lib/security':`export const checkRequestRateLimit=()=>globalThis.ownerHarness.limited?new Response('limited',{status:429}):null;`,
 '@/lib/operational-entities/native-verification-server':nativeSource,
 '@/lib/supabase/service-role':`export function createServiceRoleClient(){const q={select(){return q},eq(){return q},order(){return q},limit(){return Promise.resolve({data:globalThis.ownerHarness.audit,error:null})}};return {from(){return q}};}`,
 '@/lib/trust-receipts/authority-signature-key':`export async function authorityReceiptSigningKey(){return globalThis.ownerHarness.key??null;}`,
};
await build({entryPoints:[path.join(root,'app/api/operational-entities/[entityId]/owner-revocation/route.ts')],outfile:path.join(tmp,'route.mjs'),bundle:true,format:'esm',platform:'node',plugins:[{name:'fixed-test-boundaries',setup(b){b.onResolve({filter:/.*/},args=>{if(args.path in stubs)return {path:args.path,namespace:'stub'};if(args.path.startsWith('@/'))return {path:path.join(root,args.path.slice(2)+'.ts')};});b.onLoad({filter:/.*/,namespace:'stub'},args=>({contents:stubs[args.path],loader:'js'}));}}]});
const route=await import(pathToFileURL(path.join(tmp,'route.mjs')).href);
const id='98d8e319-d186-409b-b13c-919cf84f01e2';
const entity='agent:original';
const reset=()=>globalThis.ownerHarness={user:'owner',role:'owner',tenant:'tenant',entity,credential:{credential_id:id,state:'ACTIVE',revoked_at:null},events:[],audit:[],writes:0,reevaluation:'TRIGGERED'};
const req=(method='POST',overrides={})=>new Request('https://acceptance.example/api/revoke'+(method==='GET'?'?credentialId='+id:''),{method,headers:{origin:'https://acceptance.example','content-type':'application/json','x-enterprise-id':'tenant',...overrides},...(method==='POST'?{body:JSON.stringify({credentialId:id,confirmation:id,reason:'explicit owner request'})}:{})});
const params={params:Promise.resolve({entityId:entity})};
test('unauthenticated requests cannot mutate',async()=>{const h=reset();h.user=null;assert.equal((await route.POST(req(),params)).status,401);assert.equal(h.writes,0);});
test('reviewer and observer cannot mutate',async()=>{for(const role of ['reviewer','observer']){const h=reset();h.role=role;assert.equal((await route.POST(req(),params)).status,403);assert.equal(h.writes,0);}});
test('foreign tenant cannot mutate',async()=>{const h=reset();assert.equal((await route.POST(req('POST',{'x-enterprise-id':'foreign'}),params)).status,403);assert.equal(h.writes,0);});
test('cross-origin request cannot mutate',async()=>{const h=reset();assert.notEqual((await route.POST(req('POST',{origin:'https://foreign.example'}),params)).status,200);assert.equal(h.writes,0);});
test('rate limit precedes mutation',async()=>{const h=reset();h.limited=true;assert.equal((await route.POST(req(),params)).status,429);assert.equal(h.writes,0);});
test('supported owner action and repeat retain one mutation',async()=>{const h=reset();const first=await route.POST(req(),params);assert.equal(first.status,200);const body=await first.json();assert.equal(body.snapshot.credential.state,'REVOKED');assert.equal(body.snapshot.audit.signatureStatus,'NOT_VERIFIED');assert.match(first.headers.get('cache-control'),/no-store/);await route.POST(req(),params);assert.equal(h.writes,1);assert.deepEqual(h.roles,['owner','admin']);});
test('uncertain mutation uses read-only reconciliation',async()=>{const h=reset();h.uncertain=true;assert.equal((await route.POST(req(),params)).status,409);const r=await route.GET(req('GET'),params);assert.equal((await r.json()).snapshot.credential.state,'REVOKED');assert.equal(h.writes,1);});
test('persisted unsigned audit is never labelled signed',async()=>{const h=reset();h.events=[{event_id:'event-1',event_type:'CREDENTIAL_REVOKED',payload:{credentialId:id}}];h.audit=[{metadata:{eventId:'event-1',revocationReceipt:{cryptographic_verification:{status:'NOT_CONFIGURED'}}}}];const r=await route.GET(req('GET'),params);assert.equal((await r.json()).snapshot.audit.signatureStatus,'NOT_CONFIGURED');});
test('persisted signed audit is verified against the configured key and exact target',async()=>{
 const h=reset();const keys=generateKeyPairSync('ed25519');h.key={keyId:'test-only',privateKey:keys.privateKey};
 const payload={event_id:'event-1',enterprise_id:h.tenant,operational_entity_id:entity,payload:{credentialId:id},event_type:'CREDENTIAL_REVOKED'};
 const proof=signAuthorityReceipt(payload,{tenantId:h.tenant,receiptId:'event-1',keyId:h.key.keyId,privateKey:h.key.privateKey});
 h.events=[{event_id:'event-1',event_type:'CREDENTIAL_REVOKED',payload:{credentialId:id}}];h.audit=[{metadata:{eventId:'event-1',revocationReceipt:{...payload,cryptographic_verification:{status:'SIGNED',proof}}}}];
 assert.equal((await (await route.GET(req('GET'),params)).json()).snapshot.audit.signatureStatus,'VERIFIED');
 h.audit[0].metadata.revocationReceipt.event_type='tampered';
 assert.equal((await (await route.GET(req('GET'),params)).json()).snapshot.audit.signatureStatus,'NOT_VERIFIED');
});
