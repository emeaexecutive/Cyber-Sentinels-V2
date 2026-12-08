// Isolated native Node/OpenSSL pilot only. Never imported by application signing paths.
import {generateKeyPairSync,sign,verify,createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {canonicalize} from '../../src/lib/trust-core/canonicalize.ts';
import {signAuthorityReceipt,verifyAuthorityReceipt} from '../../lib/trust-receipts/authority-signature.ts';
const bench=(run,n=200)=>{const values=[];for(let i=0;i<n;i++){const at=performance.now();run();values.push(performance.now()-at);}values.sort((a,b)=>a-b);return {samples:n,p50Ms:values[Math.ceil(.5*n)-1],p95Ms:values[Math.ceil(.95*n)-1],p99Ms:values[Math.ceil(.99*n)-1],throughputPerSecond:n/(values.reduce((a,b)=>a+b,0)/1000)};};
const algorithms=['ed25519','ml-dsa-65'],keys=new Map(),results=[];
const payload={version:'isolated-evidence-pilot-v2',tenantId:'synthetic:tenant',transactionId:'synthetic:payment',canonicalRequestDigest:createHash('sha256').update('synthetic request').digest('hex'),decision:'ALLOW',effectCount:1};
const message=(algorithm,keyId)=>Buffer.from(canonicalize({domain:'cyber-sentinels:isolated-crypto-pilot:v2',verificationPolicy:'HYBRID_REQUIRED_BOTH_V2',algorithm,keyId,payload}));
const signatures=[];
for(const algorithm of algorithms){
 const started=performance.now(),pair=generateKeyPairSync(algorithm),keygenMs=performance.now()-started,keyId='pilot:'+algorithm;keys.set(keyId,pair.publicKey);
 const data=message(algorithm,keyId),signature=sign(null,data,pair.privateKey);assert.equal(verify(null,data,pair.publicKey,signature),true);
 const signLatency=bench(()=>sign(null,data,pair.privateKey)),verifyLatency=bench(()=>assert.equal(verify(null,data,pair.publicKey,signature),true));
 results.push({algorithm,keygenMs,signatureBytes:signature.length,publicKeyDerBytes:pair.publicKey.export({type:'spki',format:'der'}).length,receiptJsonBytes:Buffer.byteLength(JSON.stringify({version:'isolated-evidence-pilot-v2',verificationPolicy:'HYBRID_REQUIRED_BOTH_V2',payload,algorithm,keyId,signature:signature.toString('base64url')})),signLatency,verifyLatency});
 signatures.push({algorithm,keyId,signature:signature.toString('base64url')});
}
function verifyPolicy(proofs,required){
 if(JSON.stringify(required)!==JSON.stringify(algorithms))return false;
 if(proofs.length!==required.length||new Set(proofs.map(p=>p.algorithm)).size!==required.length)return false;
 return required.every(algorithm=>{const p=proofs.find(p=>p.algorithm===algorithm),key=p&&keys.get(p.keyId);return key?.asymmetricKeyType===algorithm&&verify(null,message(algorithm,p.keyId),key,Buffer.from(p.signature,'base64url'));});
}
assert.equal(verifyPolicy(signatures,algorithms),true);
assert.equal(verifyPolicy(signatures.filter(s=>s.algorithm==='ed25519'),algorithms),false);
assert.equal(verifyPolicy([{...signatures[0],algorithm:'ml-dsa-65'},signatures[1]],algorithms),false);
assert.equal(verifyPolicy([{...signatures[0],signature:'A'.repeat(86)},signatures[1]],algorithms),false);
assert.equal(verifyPolicy([{...signatures[0],keyId:'unknown'},signatures[1]],algorithms),false);
assert.equal(verifyPolicy([signatures[0]],['ed25519']),false); // A weaker caller policy cannot reinterpret hybrid evidence.
payload.decision='DENY';assert.equal(verifyPolicy(signatures,algorithms),false);payload.decision='ALLOW';
const historical=generateKeyPairSync('ed25519'),legacyReceipt={version:'historical-evidence-v1',decision:'ALLOW'},legacy=signAuthorityReceipt(legacyReceipt,{tenantId:'synthetic:tenant',receiptId:'historical:receipt',keyId:'historical:ed25519',privateKey:historical.privateKey});
assert.equal(verifyAuthorityReceipt(legacyReceipt,legacy,{tenantId:'synthetic:tenant',receiptId:'historical:receipt',trustedKeys:new Map([['historical:ed25519',historical.publicKey]])}),true);
assert.equal(verifyAuthorityReceipt(payload,signatures[0],{tenantId:'synthetic:tenant',receiptId:'historical:receipt',trustedKeys:new Map([['pilot:ed25519',keys.get('pilot:ed25519')]])}),false);
const ml=results.find(r=>r.algorithm==='ml-dsa-65'),ed=results.find(r=>r.algorithm==='ed25519');
console.log(JSON.stringify({candidateSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),environment:'ISOLATED_LOCAL_NODE24_NATIVE_OPENSSL_PILOT_NOT_HOSTED',node:process.version,openssl:process.versions.openssl,fipsModeValidated:false,productionQualified:false,results,storageProjection:{receiptCount:1000000,additionalJsonBytes:(ml.receiptJsonBytes-ed.receiptJsonBytes)*1000000,assumption:'One independent ML-DSA-65 signature in place of one Ed25519 signature; excludes database indexes, replication and backups'},hybridReceiptJsonBytes:Buffer.byteLength(JSON.stringify({version:'isolated-evidence-pilot-v2',verificationPolicy:'HYBRID_REQUIRED_BOTH_V2',payload,proofs:signatures})),hybridPolicy:'REQUIRE_BOTH_Ed25519_AND_ML-DSA-65',checks:{hybridBoth:true,missingSignatureRejected:true,algorithmConfusionRejected:true,tamperedSignatureRejected:true,unknownKeyRejected:true,historicalEd25519ExplicitPolicy:true,downgradedPolicyRejected:true,payloadTamperRejected:true,hybridCannotMasqueradeAsV1:true},applicationSdkCompatibility:'NOT_SUPPORTED_BY_EXISTING_V1_RECEIPT_SCHEMA; PILOT_ONLY',rollback:'Discard pilot output and runtime; application v1 signer and immutable historical receipts unchanged',privateKeysPersisted:false},null,2));
