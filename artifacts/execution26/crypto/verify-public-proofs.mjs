import {readFileSync,writeFileSync} from 'node:fs';
import {createPublicKey} from 'node:crypto';
import assert from 'node:assert/strict';
import {reconstructDecision} from '../../../lib/replicant/engine.ts';
import {receiptKeyFingerprint} from '../../../lib/trust-receipts/key-lifecycle.ts';
import {hashCanonical} from '../../../src/lib/trust-core/hash.ts';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const matrix=read('artifacts/execution26/agent-evaluation-matrix.json'),lifecycle=read('artifacts/execution26/crypto/treasury-lifecycle-matrix.json');
assert.equal(matrix.sourceTreeDirty,false);assert.equal(lifecycle.sourceTreeDirty,false);assert.equal(matrix.candidateSha,lifecycle.candidateSha);
let count=0;
function context(proof){return {tenantId:proof.bundle.tenantId,operatorId:'independent-local-auditor',canInvestigate:true,trustedKeys:new Map(Object.entries(proof.publicVerificationKeys??proof.publicKeys).map(([id,pem])=>[id,createPublicKey(pem)])),trustedDestinationKeyIds:new Set(['destination'])};}
for(const row of matrix.scenarios){const proof=read(row.evidenceFile),report=reconstructDecision(proof.bundle,context(proof));assert.equal(row.status,'PASS');assert.equal(report.reportDigest,proof.report.reportDigest);count++;}
const before=read('artifacts/execution26/crypto/proofs/rotation-before.json'),after=read('artifacts/execution26/crypto/proofs/rotation-after.json');
const retiredAt=new Date(Date.parse(before.bundle.decidedAt)+10).toISOString(),c=context(after),keyPolicies=new Map();
// These PUBLIC fixture parameters are deterministically reconstructed from the pinned test.
// The resulting metadata digest must match the one already bound into the saved report.
for(const [id,key] of c.trustedKeys)keyPolicies.set(id,{version:'receipt-key-policy-v1',tenantId:after.bundle.tenantId,keyId:id,owner:'synthetic-operator',algorithm:'Ed25519',purpose:id==='destination'?'DESTINATION_OUTCOME':'AUTHORITY_RECEIPT',publicKeyFingerprint:receiptKeyFingerprint(key),validFrom:id==='platform:v2'?retiredAt:new Date(Date.parse(retiredAt)-60000).toISOString(),state:id==='platform'?'RETIRED':'ACTIVE',retiredAt:id==='platform'?retiredAt:null,compromisedAt:null});
const historicalKeyAnchors=new Map(before.bundle.evidence.map(e=>[hashCanonical(e),{observedAt:e.occurredAt,source:'controlled-readonly-ledger'}]));
assert.equal(hashCanonical({keyPolicies:[...keyPolicies].sort(([a],[z])=>a.localeCompare(z))}),after.report.keyTrust.metadataDigest);
const lifecycleContext={...c,keyPolicies,historicalKeyAnchors};
for(const row of lifecycle.scenarios.filter(row=>row.proof)){
 const proof=read(row.proof),report=reconstructDecision(proof.bundle,row.scenarioId==='rotation-after'?lifecycleContext:context(proof));assert.equal(report.reportDigest,proof.report.reportDigest);count++;
}
const historical=reconstructDecision(before.bundle,lifecycleContext);assert.equal(historical.status,'VERIFIED');assert.equal(historical.keyTrust.mode,'LIFECYCLE_ENFORCED');
const compromised=new Map(keyPolicies);compromised.set('platform',{...compromised.get('platform'),state:'COMPROMISED',compromisedAt:retiredAt});
const anchored=reconstructDecision(before.bundle,{...lifecycleContext,keyPolicies:compromised});assert.equal(anchored.status,'VERIFIED');
const uncertain=reconstructDecision(before.bundle,{...lifecycleContext,keyPolicies:compromised,historicalKeyAnchors:new Map()});assert.equal(uncertain.status,'INCONCLUSIVE');
writeFileSync('artifacts/execution26/crypto/reproduced-historical-policy.json',JSON.stringify({candidateSha:matrix.candidateSha,scope:'Controlled PUBLIC fixture policy, reproduced from pinned test parameters and matched to saved report metadata digest; not a deployed trust anchor service',keyPolicies:Object.fromEntries(keyPolicies),historicalKeyAnchors:Object.fromEntries(historicalKeyAnchors),historicalReverification:historical,knownCompromiseAnchored:anchored,missingProvenance:uncertain,originalReceiptRecordsChanged:false},null,2)+'\n');
console.log(JSON.stringify({candidateSha:matrix.candidateSha,matchingSavedProofReportDigests:count,lifecycleHistoricalReverification:historical.status,anchoredKnownCompromise:anchored.status,missingProvenance:uncertain.status,privateKeysUsed:false}));
