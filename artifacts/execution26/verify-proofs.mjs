import {readFileSync} from 'node:fs';
import {createPublicKey} from 'node:crypto';
import assert from 'node:assert/strict';
import {reconstructDecision} from '../../lib/replicant/engine.ts';
const matrix=JSON.parse(readFileSync('artifacts/execution26/agent-evaluation-matrix.json','utf8'));
assert.equal(matrix.sourceTreeDirty,false);
assert.equal(matrix.scenarios.length,33);
for(const scenario of matrix.scenarios){
  assert.equal(scenario.status,'PASS');
  const proof=JSON.parse(readFileSync(scenario.evidenceFile,'utf8'));
  assert.equal(proof.candidateSha,matrix.candidateSha);
  const keys=new Map(Object.entries(proof.publicVerificationKeys).map(([id,pem])=>[id,createPublicKey(pem)]));
  const report=reconstructDecision(proof.bundle,{tenantId:proof.bundle.tenantId,operatorId:'independent-local-auditor',canInvestigate:true,trustedKeys:keys,trustedDestinationKeyIds:new Set(['destination'])});
  assert.equal(report.reportDigest,proof.report.reportDigest);
  assert.equal(report.status,scenario.replicantVerificationResult);
}
console.log('PASS: independently reconstructed all 33 saved proofs at '+matrix.candidateSha);
