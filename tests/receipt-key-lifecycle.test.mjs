import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {receiptKeyFingerprint,keyLifecycleVerdict,validateReceiptKeyPolicy,receiptVerificationPolicy} from '../lib/trust-receipts/key-lifecycle.ts';
import {signAuthorityReceipt,verifyAuthorityReceipt} from '../lib/trust-receipts/authority-signature.ts';
import {authorityReceiptSigningKey} from '../lib/trust-receipts/authority-signature-key.ts';
import {syntheticInvestigation} from '../lib/replicant/fixtures.ts';
import {reconstructDecision} from '../lib/replicant/engine.ts';
import {hashCanonical} from '../src/lib/trust-core/hash.ts';
const pair=generateKeyPairSync('ed25519'),from='2026-01-01T00:00:00.000Z',at='2026-12-01T00:00:00.000Z',cutoff='2026-12-02T00:00:00.000Z';
const policy=(overrides={})=>({version:'receipt-key-policy-v1',tenantId:'tenant:synthetic',keyId:'receipt:v1',owner:'operator',algorithm:'Ed25519',purpose:'AUTHORITY_RECEIPT',publicKeyFingerprint:receiptKeyFingerprint(pair.publicKey),validFrom:from,state:'ACTIVE',retiredAt:null,compromisedAt:null,...overrides});
const verdict=(p,more={})=>keyLifecycleVerdict({policy:p,key:pair.publicKey,tenantId:p.tenantId,keyId:p.keyId,purpose:p.purpose,eventAt:at,mode:'HISTORICAL',...more});
test('active key signs; retired key cannot sign fresh authorizations even with retained private key',()=>{
 const receipt={decision:'ALLOW'},input={tenantId:'tenant:synthetic',receiptId:'request:1',keyId:'receipt:v1',privateKey:pair.privateKey,keyPolicy:policy(),signingAt:at};
 const sig=signAuthorityReceipt(receipt,input);assert.equal(verifyAuthorityReceipt(receipt,sig,{...input,trustedKeys:new Map([['receipt:v1',pair.publicKey]])}),true);
 assert.throws(()=>signAuthorityReceipt(receipt,{...input,keyPolicy:policy({state:'RETIRED',retiredAt:cutoff})}),/KEY_NOT_ACTIVE/);
 assert.equal(verifyAuthorityReceipt(receipt,sig,{...input,trustedKeys:new Map([['receipt:v1',pair.publicKey]]),freshKeyPolicy:policy({state:'RETIRED',retiredAt:cutoff}),verificationAt:at}),false);
});
test('existing operator custody rotates by selecting new key and matching public lifecycle metadata without key-file writes',async()=>{
 const env={AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:pair.privateKey.export({type:'pkcs8',format:'pem'}),AUTHORITY_RECEIPT_KEY_ID:'receipt:v1',AUTHORITY_RECEIPT_KEY_POLICY_JSON:JSON.stringify(policy())};
 await assert.rejects(authorityReceiptSigningKey('tenant:synthetic',{AUTHORITY_RECEIPT_KEY_POLICY_JSON:JSON.stringify(policy())}));
 assert.ok(await authorityReceiptSigningKey('tenant:synthetic',env,async()=>assert.fail(),()=>at));
 for(const mutation of [{tenantId:'foreign'},{keyId:'other'},{publicKeyFingerprint:'f'.repeat(64)},{state:'RETIRED',retiredAt:cutoff},{state:'COMPROMISED',compromisedAt:cutoff}]) await assert.rejects(authorityReceiptSigningKey('tenant:synthetic',{...env,AUTHORITY_RECEIPT_KEY_POLICY_JSON:JSON.stringify(policy(mutation))},async()=>assert.fail(),()=>at));
});
test('retired historical key requires verifier-owned pre-retirement provenance',()=>{
 const p=policy({state:'RETIRED',retiredAt:cutoff});assert.equal(verdict(p).trusted,false);
 assert.equal(verdict(p,{anchor:{observedAt:at,source:'immutable-ledger:receipt'}}).trusted,true);
 assert.equal(verdict(p,{eventAt:cutoff,anchor:{observedAt:cutoff,source:'ledger'}}).trusted,false);
});
for(const [name,compromisedAt,anchor,trusted] of [
 ['unknown compromise time',null,{observedAt:at,source:'ledger'},false],
 ['missing provenance',cutoff,undefined,false],
 ['anchored before known compromise',cutoff,{observedAt:at,source:'ledger'},true],
 ['anchor at compromise',cutoff,{observedAt:cutoff,source:'ledger'},false],
 ['anchor after compromise',cutoff,{observedAt:'2026-12-03T00:00:00.000Z',source:'ledger'},false],
])test('compromised key: '+name,()=>assert.equal(verdict(policy({state:'COMPROMISED',compromisedAt}),{anchor}).trusted,trusted));
test('signature algorithm confusion, downgrade, invalid signatures and unknown identifiers fail closed',()=>{
 const receipt={decision:'ALLOW'},input={tenantId:'tenant:synthetic',receiptId:'request:1',keyId:'receipt:v1',privateKey:pair.privateKey},sig=signAuthorityReceipt(receipt,input),v={...input,trustedKeys:new Map([['receipt:v1',pair.publicKey]])};
 for(const changed of [{algorithm:'RSA'},{algorithm:'none'},{version:'authority-receipt-signature-v0'},{keyId:'unknown'},{signature:'A'.repeat(86)},{payloadDigest:'f'.repeat(64)}])assert.equal(verifyAuthorityReceipt(receipt,{...sig,...changed},v),false);
 assert.equal(verifyAuthorityReceipt(receipt,sig,{...v,trustedKeys:new Map([['receipt:v1',generateKeyPairSync('rsa',{modulusLength:2048}).publicKey]])}),false);
});
test('metadata algorithm, tenant, fingerprint and key-purpose tampering fail closed',()=>{
 for(const change of [{algorithm:'none'},{tenantId:'other'},{publicKeyFingerprint:'0'.repeat(64)},{purpose:'DESTINATION_OUTCOME'}])assert.equal(verdict(policy(change),{tenantId:'tenant:synthetic',purpose:'AUTHORITY_RECEIPT'}).trusted,false);
 assert.throws(()=>validateReceiptKeyPolicy({...policy(),privateKey:'forbidden'}));
 assert.throws(()=>receiptVerificationPolicy(new Map([['receipt:v1',pair.publicKey]]),'{}'));
 assert.throws(()=>receiptVerificationPolicy(new Map(),undefined,'{}'));
});
test('REPLICANT separates mathematically valid signatures from historical key trust; anchors cannot move to altered evidence',()=>{
 const f=syntheticInvestigation(),before=JSON.stringify(f.bundle),keyPolicies=new Map();
 for(const [id,key] of f.context.trustedKeys) keyPolicies.set(id,policy({tenantId:f.bundle.tenantId,keyId:id,publicKeyFingerprint:receiptKeyFingerprint(key),purpose:id==='synthetic-destination'?'DESTINATION_OUTCOME':'AUTHORITY_RECEIPT',state:'RETIRED',retiredAt:'2027-01-01T00:00:00.000Z'}));
 const anchors=new Map(f.bundle.evidence.map(e=>[hashCanonical(e),{observedAt:e.occurredAt,source:'pre-existing-ledger'}]));
 const context={...f.context,keyPolicies,historicalKeyAnchors:anchors};assert.equal(reconstructDecision(f.bundle,context).status,'VERIFIED');assert.equal(reconstructDecision(f.bundle,context).keyTrust.mode,'LIFECYCLE_ENFORCED');assert.equal(reconstructDecision(f.bundle,f.context).keyTrust.mode,'LEGACY_SIGNATURE_ONLY');
 const unanchored=reconstructDecision(f.bundle,{...context,historicalKeyAnchors:new Map()});assert.equal(unanchored.status,'INCONCLUSIVE');assert.ok(unanchored.integrity.every(e=>e.signatureValid));
 const compromised=new Map([...keyPolicies].map(([id,p])=>[id,{...p,state:'COMPROMISED',compromisedAt:null}]));assert.equal(reconstructDecision(f.bundle,{...context,keyPolicies:compromised}).status,'INCONCLUSIVE');
 const metadataTampered=new Map([...keyPolicies].map(([id,p])=>[id,{...p,publicKeyFingerprint:'f'.repeat(64)}]));assert.equal(reconstructDecision(f.bundle,{...context,keyPolicies:metadataTampered}).status,'INCONCLUSIVE');
 assert.equal(JSON.stringify(f.bundle),before);
});
