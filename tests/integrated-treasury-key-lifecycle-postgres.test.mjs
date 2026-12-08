import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {agentEvaluation,barrier} from './fixtures/agent-evaluation.mjs';
import {startTreasurySandbox} from '../tools/treasury/sandbox-server.mjs';
import {treasurySandboxClient} from '../examples/treasury-sandbox/client.mjs';
import {verifyAuthorityReceipt,signAuthorityReceipt} from '../lib/trust-receipts/authority-signature.ts';
import {authorityReceiptSigningKey} from '../lib/trust-receipts/authority-signature-key.ts';
import {receiptKeyFingerprint} from '../lib/trust-receipts/key-lifecycle.ts';
import {reconstructDecision} from '../lib/replicant/engine.ts';
import {verifyTreasuryExport} from '../lib/treasury/evidence.ts';
import {hashCanonical} from '../src/lib/trust-core/hash.ts';
const baseSha='2256a27ca5ec289b61aeaf428cb0341b319a0d46',candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),records=[];
after(()=>{mkdirSync('artifacts/execution26/crypto',{recursive:true});writeFileSync('artifacts/execution26/crypto/treasury-lifecycle-matrix.json',JSON.stringify({baseSha,candidateSha:candidate,sourceTreeDirty:Boolean(execFileSync('git',['diff','--name-only','HEAD','--','app','lib','src','tests','tools','package.json','package-lock.json','.github'],{encoding:'utf8'}).trim()),environment:'LOCAL_REAL_POSTGRESQL_EXISTING_TREASURY_HTTP_AND_SDK',hosted:'NOT_RUN',scenarios:records},null,2)+'\n');});
async function setup(t,options={}){const h=await agentEvaluation(t),server=await startTreasurySandbox({h,tick:false,...options});t.after(()=>server.close());return {h,server,client:treasurySandboxClient(server.url)};}
async function decide(h,client,payment=h.payment(),publicKey=h.receiptKeys.publicKey){const signed=h.signed(payment),financial=await client.authorize(signed);return h.decide(payment,{financialDecision:financial,receiptPublicKey:publicKey});}
async function verify(h,run,count,id){const proof=await h.reconstruct(run);assert.equal(proof.actualEffects,count);assert.equal(proof.report.status,'VERIFIED',JSON.stringify(proof.report.findings));assert.equal(proof.report.recordedDecision,run.decision);assert.equal(proof.report.reconstructedDecision,run.decision);assert.equal(proof.report.execution.effectCount,count);assert.equal((await h.treasury.replay(h.tenant)).valid,true);mkdirSync('artifacts/execution26/crypto/proofs',{recursive:true});const path='artifacts/execution26/crypto/proofs/'+id+'.json';writeFileSync(path,JSON.stringify({candidateSha:candidate,bundle:proof.bundle,report:proof.report,publicKeys:Object.fromEntries([...h.context.trustedKeys].map(([id,key])=>[id,key.export({type:'spki',format:'pem'})]))},null,2)+'\n');records.push({scenarioId:id,candidateSha:candidate,principal:run.payment.agentId,decision:run.decision,actualDestinationEffectCount:count,canonicalRequestDigest:run.digest,signedAuthorization:'VERIFIED',authenticatedDestinationReceipt:'VERIFIED',replay:'VERIFIED',replicant:proof.report.status,authorityChanges:h.authorityChanges,status:'PASS',proof:path});return proof;}
test('Treasury A+B: normal HTTP/SDK commit then fresh payment denied after persisted revocation',async t=>{
 const {h,client}=await setup(t),a=await decide(h,client);assert.equal(a.decision,'ALLOW');assert.equal((await client.commit(a.financial.mandateId,a.signed)).decision,'ALLOW');
 await verify(h,a,1,'A-authorized-payment');await h.revoke();
 const b=await decide(h,client,h.payment({requestId:'fresh:after-revocation'}));assert.equal(b.decision,'DENY');assert.ok(b.financial.reasons.includes('AUTHORITY_INVALID'));
 assert.equal((await client.commit('missing-mandate',b.signed)).decision,'DENY');const denied=await verify(h,b,0,'B-fresh-payment-after-revocation');assert.equal(denied.report.execution.authorityChangedBeforeExecution,true);
 assert.equal((await client.observe()).length,1);const original=await h.reconstruct(a);assert.equal(original.report.status,'VERIFIED');assert.equal(original.report.recordedDecision,'ALLOW');assert.equal(original.report.execution.effectCount,1);
});
test('Treasury C: normal HTTP ALLOW preserved while revocation barrier blocks commit',async t=>{
 const arrived=barrier(),release=barrier(),{h,client}=await setup(t,{beforeCommit:async()=>{arrived.release();await release.promise;}}),run=await decide(h,client);
 const pending=client.commit(run.financial.mandateId,run.signed);await arrived.promise;await h.revoke();release.release();assert.equal((await pending).decision,'DENY');
 const proof=await verify(h,run,0,'C-revocation-after-allow');assert.equal(proof.report.recordedDecision,'ALLOW');assert.equal(proof.report.execution.authorityChangedBeforeExecution,true);
});
test('Treasury D: lost HTTP response after commitment and concurrent original-key retries reconcile one effect',async t=>{
 const {h,client,server}=await setup(t),run=await decide(h,client);
 await assert.rejects(fetch(server.url+'/api/commit?drop=1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mandateId:run.financial.mandateId,signed:run.signed})}));
 assert.equal((await client.observe()).length,1);
 const retries=await Promise.all(Array.from({length:8},()=>client.commit(run.financial.mandateId,run.signed)));assert.ok(retries.every(r=>r.decision==='DENY'&&r.reasons.includes('IDEMPOTENCY_REPLAY')));
 const proof=await verify(h,run,1,'D-timeout-and-concurrent-retries');assert.equal(proof.report.execution.requestDigest,run.digest);
});
test('Treasury signing rotation: existing operator custody, retired rejection and historical evidence continuity',async t=>{
 const {h,client}=await setup(t),generation1=await decide(h,client);await client.commit(generation1.financial.mandateId,generation1.signed);
 const before=await verify(h,generation1,1,'rotation-before'),serialized=JSON.stringify(before.bundle);
 const anchors=new Map(before.bundle.evidence.map(e=>[hashCanonical(e),{observedAt:e.occurredAt,source:'controlled-readonly-ledger'}]));
 h.advance(10);const retiredAt=new Date(h.deps.now()).toISOString(),next=generateKeyPairSync('ed25519');
 const policy=(keyId,key,state='ACTIVE')=>({version:'receipt-key-policy-v1',tenantId:h.tenant,keyId,owner:'synthetic-operator',algorithm:'Ed25519',purpose:keyId==='destination'?'DESTINATION_OUTCOME':'AUTHORITY_RECEIPT',publicKeyFingerprint:receiptKeyFingerprint(key),validFrom:new Date(h.deps.now()-60000).toISOString(),state,retiredAt:state==='RETIRED'?retiredAt:null,compromisedAt:null});
 const oldPolicy=policy('platform',h.receiptKeys.publicKey,'RETIRED'),newPolicy={...policy('platform:v2',next.publicKey),validFrom:retiredAt};
 const loaderEnv={AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:next.privateKey.export({type:'pkcs8',format:'pem'}),AUTHORITY_RECEIPT_KEY_ID:'platform:v2',AUTHORITY_RECEIPT_KEY_POLICY_JSON:JSON.stringify(newPolicy)};
 const loaded=await authorityReceiptSigningKey(h.tenant,loaderEnv,async()=>assert.fail('no key files'),()=>retiredAt);
 h.treasury=h.make(undefined,{signingKey:loaded.privateKey,signingKeyId:loaded.keyId,signingKeyPolicy:loaded.keyPolicy});h.setEvidenceSigner('platform:v2',next);
 // The HTTP entry point holds h and reads the rotated service; no alternate payment implementation.
 h.context.keyPolicies=new Map([['platform',oldPolicy],['platform:v2',newPolicy],['destination',policy('destination',h.context.trustedKeys.get('destination'))]]);h.context.historicalKeyAnchors=anchors;
 h.advance(1001);
 const generation2=await decide(h,client,h.payment({requestId:'rotation:new-payment'}),next.publicKey);assert.equal(generation2.financial.signature.keyId,'platform:v2');assert.equal((await client.commit(generation2.financial.mandateId,generation2.signed)).decision,'ALLOW');
 assert.throws(()=>signAuthorityReceipt({decision:'ALLOW'},{tenantId:h.tenant,receiptId:'new:forbidden',keyId:'platform',privateKey:h.receiptKeys.privateKey,keyPolicy:oldPolicy,signingAt:retiredAt}),/KEY_NOT_ACTIVE/);
 const forbidden=h.make(undefined,{signingKey:h.receiptKeys.privateKey,signingKeyId:'platform',signingKeyPolicy:oldPolicy});await assert.rejects(forbidden.authorize(h.tenant,h.signed(h.payment({requestId:'old:key-fresh-action',amountMinor:1}))),/KEY_NOT_ACTIVE/);
 assert.equal((await client.observe()).length,2);
 const snapshot=await h.treasury.snapshot(h.tenant),exported=await client.evidence();assert.equal(exported.signature.keyId,'platform:v2');
 const original=exported.events.find(e=>e.event.digest===generation1.financial.event.digest);assert.deepEqual(original.signature,generation1.financial.signature);assert.equal(original.signatureProvenance,'ORIGINAL_EVENT_RECEIPT');
 const newer=exported.events.find(e=>e.event.digest===generation2.financial.event.digest);assert.deepEqual(newer.signature,generation2.financial.signature);
 assert.equal(verifyTreasuryExport(exported,new Map([['sandbox:receipt:v1',h.receiptKeys.publicKey],['platform:v2',next.publicKey]]),{tenantId:h.tenant,head:snapshot.head,count:snapshot.count}),true);
 const relabeled=structuredClone(exported);relabeled.events[0].signatureProvenance='ORIGINAL_EVENT_RECEIPT';assert.equal(verifyTreasuryExport(relabeled,new Map([['sandbox:receipt:v1',h.receiptKeys.publicKey],['platform:v2',next.publicKey]]),{tenantId:h.tenant,head:snapshot.head,count:snapshot.count}),false);
 const after=await verify(h,generation2,1,'rotation-after');assert.ok(after.bundle.evidence.filter(e=>e.kind!=='OUTCOME').every(e=>e.signature.keyId==='platform:v2'));
 assert.equal(reconstructDecision(before.bundle,h.context).status,'VERIFIED');assert.equal(JSON.stringify(before.bundle),serialized);
 const compromised=new Map(h.context.keyPolicies);compromised.set('platform',{...oldPolicy,state:'COMPROMISED',compromisedAt:retiredAt});
 assert.equal(reconstructDecision(before.bundle,{...h.context,keyPolicies:compromised}).status,'VERIFIED');
 const uncertain=reconstructDecision(before.bundle,{...h.context,keyPolicies:compromised,historicalKeyAnchors:new Map()});assert.equal(uncertain.status,'INCONCLUSIVE');assert.ok(uncertain.integrity.every(e=>e.signatureValid));
 const unknownCompromise=new Map(compromised);unknownCompromise.set('platform',{...compromised.get('platform'),compromisedAt:null});assert.equal(reconstructDecision(before.bundle,{...h.context,keyPolicies:unknownCompromise}).status,'INCONCLUSIVE');
 records.push({scenarioId:'compromised-key-historical-policy',candidateSha:candidate,anchoredPreCompromise:'VERIFIED',missingProvenance:'INCONCLUSIVE',unknownCompromiseTime:'INCONCLUSIVE',historicalEvidenceRewritten:false,destinationEffects:2,status:'PASS'});
});
