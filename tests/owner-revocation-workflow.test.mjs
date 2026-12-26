import assert from 'node:assert/strict';
import test from 'node:test';
import { assertOwnerRevocationInput, assertSameOrigin, executeOwnerRevocation, readOwnerRevocationBody } from '../lib/operational-entities/owner-revocation-workflow.ts';
const id='98d8e319-d186-409b-b13c-919cf84f01e2';
const input=()=>({credentialId:id,confirmation:id,reason:'Owner requested revocation'});
const snapshot=(state='ACTIVE')=>({credential:{credential_id:id,state,revoked_at:state==='REVOKED'?'2026-12-26T10:00:00Z':null},audit:{eventIds:[],digestStatus:'PENDING',signatureStatus:'NOT_VERIFIED'}});
test('requires exact credential confirmation and bounded reason',()=>{
 for(const change of [{confirmation:'other'},{reason:''},{reason:'x'.repeat(501)},{credentialId:'not-a-uuid'},{action:'rotate_credential'}])assert.throws(()=>assertOwnerRevocationInput({...input(),...change}));
 assert.equal(assertOwnerRevocationInput(input()).credentialId,id);
});
test('browser action requires same-origin JSON without relaxing security',()=>{
 const req=(headers)=>new Request('https://acceptance.example/api/revoke',{method:'POST',headers});
 assert.doesNotThrow(()=>assertSameOrigin(req({origin:'https://acceptance.example','content-type':'application/json','sec-fetch-site':'same-origin'})));
 for(const headers of [{origin:'https://evil.example','content-type':'application/json'},{'content-type':'application/json'},{origin:'https://acceptance.example','content-type':'text/plain'},{origin:'https://acceptance.example','content-type':'application/json','sec-fetch-site':'cross-site'}])assert.throws(()=>assertSameOrigin(req(headers)));
});
test('reads before mutation and confirms persisted revocation afterward',async()=>{
 const calls=[];
 const result=await executeOwnerRevocation(input(),{read:async()=>{calls.push('read');return snapshot(calls.length===1?'ACTIVE':'REVOKED');},revoke:async(credential,reason)=>{calls.push('revoke');assert.equal(credential,id);assert.equal(reason,input().reason);return {canonicalReevaluation:'TRIGGERED'};}});
 assert.deepEqual(calls,['read','revoke','read']);assert.equal(result.action,'REVOKED_PERSISTED');
 assert.equal(result.snapshot.audit.signatureStatus,'NOT_VERIFIED');
});
test('already revoked credentials produce no mutation or repeated audit',async()=>{
 let writes=0;const r=await executeOwnerRevocation(input(),{read:async()=>snapshot('REVOKED'),revoke:async()=>{writes++;}});
 assert.equal(writes,0);assert.equal(r.action,'NOT_REPEATED');
});
test('unknown outcome is not automatically retried',async()=>{
 let writes=0;await assert.rejects(executeOwnerRevocation(input(),{read:async()=>snapshot(),revoke:async()=>{writes++;throw Error('connection lost');}}),/connection lost/);assert.equal(writes,1);
});
test('mismatched credential blocks the mutation',async()=>{
 let writes=0;await assert.rejects(executeOwnerRevocation(input(),{read:async()=>({...snapshot(),credential:{...snapshot().credential,credential_id:'other'}}),revoke:async()=>{writes++;}}),/BINDING_MISMATCH/);assert.equal(writes,0);
});
test('missing persisted effect is never reported as complete',async()=>{
 await assert.rejects(executeOwnerRevocation(input(),{read:async()=>snapshot(),revoke:async()=>({canonicalReevaluation:'TRIGGERED'})}),/NOT_VERIFIED/);
});
test('retired credentials are not reactivated or rotated',async()=>{
 let writes=0;await assert.rejects(executeOwnerRevocation(input(),{read:async()=>snapshot('RETIRED'),revoke:async()=>{writes++;}}),/NOT_REVOCABLE/);assert.equal(writes,0);
});
test('partial canonical reevaluation remains visible after persisted revoke',async()=>{
 let reads=0;const r=await executeOwnerRevocation(input(),{read:async()=>snapshot(++reads===1?'ACTIVE':'REVOKED'),revoke:async()=>({canonicalReevaluation:'FAILED_RETRYABLE'})});
 assert.equal(r.canonicalReevaluation,'FAILED_RETRYABLE');assert.equal(r.snapshot.audit.signatureStatus,'NOT_VERIFIED');
});
test('body bound applies without trusting content-length',async()=>{
 const large=new Request('https://acceptance.example/',{method:'POST',body:'x'.repeat(4097)});
 await assert.rejects(readOwnerRevocationBody(large),/INPUT_TOO_LARGE/);
 const valid=new Request('https://acceptance.example/',{method:'POST',body:JSON.stringify(input())});
 assert.deepEqual(await readOwnerRevocationBody(valid),input());
});
