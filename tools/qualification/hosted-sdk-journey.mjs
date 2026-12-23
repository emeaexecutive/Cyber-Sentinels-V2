import fs from 'node:fs';
import {verifyResumeCheckpoint,prepareResumeSource,resolveResumedAgent} from './hosted-sdk-resume.mjs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import crypto from 'node:crypto';
import {bindQualificationOwner,executeRecordedRequest,applyCustomerExecutionEnvironment,journeyFailureDiagnostic} from './hosted-sdk-inputs.mjs';
const customerCredentialNames=applyCustomerExecutionEnvironment();
import {execFileSync} from 'node:child_process';
import {sameSealedText} from './hosted-runner-boundaries.mjs';
const args=process.argv.slice(2);
if(!args.includes('--execute')){console.log('PREPARED_NOT_RUN: guarded Agent Gamma SDK registration, Ed25519 proof, authority, ALLOW/REVIEW/DENY, receipt/replay, revocation and attack checks. Requires an approved exact deployment, isolated backend/gateway and synthetic test API key.');process.exit(0);}
const index=args.indexOf('--context');if(index<0)throw Error('Context required');
const c=JSON.parse(fs.readFileSync(args[index+1],'utf8'));
const receiptPath=c.sdkReceiptPath??'sdk-journey-receipt.json';
if(fs.existsSync(receiptPath))throw Error('EXISTING_JOURNEY_RECEIPT_REQUIRES_RECONCILIATION');
const diagnosticPath=receiptPath+'.stages.jsonl';
if(fs.existsSync(diagnosticPath))throw Error('EXISTING_STAGE_JOURNAL_REQUIRES_RECONCILIATION');
const diagnostic=event=>{const row={at:new Date().toISOString(),...event};fs.appendFileSync(diagnosticPath,JSON.stringify(row)+'\n');process.stderr.write('SDK_STAGE '+JSON.stringify(row)+'\n');};
if(c.projectId!=='prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk'||! /^[a-f0-9]{40}$/.test(c.sourceSha)||c.deploymentSha!==c.sourceSha||!c.executionApproval||!c.backendIsolationVerified||!c.gatewayOrIsolatedBackendReceipt||!c.syntheticFixturesApproved||!c.mutationsApproved||!c.sdkJourneyApproved||c.deploymentId==='dpl_3wen1RKj7B6Ck7Rryk6qnEmTfeUE')throw Error('SDK journey gates absent');
const origin=new URL(c.origin);if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||!c.verifiedAcceptanceHosts?.includes(origin.hostname)||/cybersentinels\.com$|supabase\.(co|com)$/.test(origin.hostname))throw Error('Target rejected');
const apiKey=process.env.ACCEPTANCE_TEST_API_KEY;if(!apiKey||!/^cs_test_[A-Za-z0-9_-]{12}\.[A-Za-z0-9_-]{43}$/.test(apiKey))throw Error('Approved synthetic test key required');
const nativeFetch=globalThis.fetch;let requests=0;const receipts=[];const humanReviews=[];
globalThis.fetch=async(input,init={})=>{
 const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(u.origin!==origin.origin||!u.pathname.startsWith('/api/')||++requests>100)throw Error('Request scope rejected');
 const headers=new Headers(init.headers);if(process.env.ACCEPTANCE_VERCEL_SESSION)headers.set('cookie',process.env.ACCEPTANCE_VERCEL_SESSION);
 if(process.env.VERCEL_OIDC_TOKEN)headers.set('x-vercel-trusted-oidc-idp-token',process.env.VERCEL_OIDC_TOKEN);
 const r=await executeRecordedRequest(input,{...init,headers,redirect:'manual',signal:AbortSignal.timeout(15000)},receipts,nativeFetch,diagnostic);
 if(r.status>=300&&r.status<400)throw Error('Redirect rejected');return r;
};
// The reviewed Gamma example imports only the public SDK. Use its exact source
// and the local pinned SDK without installing packages or modifying the candidate.
const sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const actualSha=execFileSync('git',['-c',`safe.directory=${sourceRoot}`,'rev-parse','HEAD'],{cwd:sourceRoot,encoding:'utf8'}).trim();
if(actualSha!==c.sourceSha)throw Error('SDK source SHA mismatch');
for(const file of ['examples/agent-gamma/gamma.mjs','packages/cyber-sentinels-sdk/src/index.ts']){const sealed=execFileSync('git',['-c',`safe.directory=${sourceRoot}`,'show',`${c.sourceSha}:${file}`],{cwd:sourceRoot});if(!sameSealedText(sealed,fs.readFileSync(path.join(sourceRoot,file))))throw Error('SDK source differs from qualified commit');}
let source=fs.readFileSync(path.join(sourceRoot,'examples/agent-gamma/gamma.mjs'),'utf8');
const sourceDigest=crypto.createHash('sha256').update(source).digest('hex');
source=bindQualificationOwner(source,c);
let resumeCheckpoint=null;
if(c.resume){
 const evidenceRoot=path.resolve(sourceRoot,'../../artifacts/execution26-hosted-customer-20261217');
 const prior=fs.readFileSync(path.join(evidenceRoot,'3f01d4df/sdk-journey-receipt-original-failed-20261217T1534Z.json'));
 const reconciliation=JSON.parse(fs.readFileSync(path.join(evidenceRoot,'supported-owner-credential-reconciliation.json'),'utf8'));
 resumeCheckpoint=verifyResumeCheckpoint(c,prior,reconciliation);source=prepareResumeSource(source);
 globalThis.execution26ResumeAgent=cs=>resolveResumedAgent(cs,c,resumeCheckpoint);
 diagnostic({phase:'RESUME_VERIFIED',stage:'existing_agent_reconciliation',...resumeCheckpoint});
}
source=source.replace('"@cyber-sentinels/sdk"',JSON.stringify(pathToFileURL(path.join(sourceRoot,'packages/cyber-sentinels-sdk/src/index.ts')).href));
// Qualification cannot turn an automated API call into a claimed human approval.
const reviewAnchor='const resolvedReview = await timed("review_resolution",';
if(source.split(reviewAnchor).length!==2||source.split('result: "SUCCEEDED"').length!==2)throw Error('Reviewed SDK example shape changed');
source=source.replace(reviewAnchor,'await globalThis.execution26HumanReview(reviewDecision, agent);\n'+reviewAnchor)
 .replace('Customer Zero authorized reviewer approved this exact staging action.','Interactive human operator explicitly approved this exact synthetic staging action.')
 .replace('result: "SUCCEEDED"','result: "UNKNOWN"');
globalThis.execution26HumanReview=async(decision,agent)=>{
 if(!process.stdin.isTTY||!process.stderr.isTTY)throw Error('HUMAN_REVIEW_REQUIRED_INTERACTIVE_OPERATOR_ABSENT');
 const {createInterface}=await import('node:readline/promises');
 const terminal=createInterface({input:process.stdin,output:process.stderr});
 try {
  process.stderr.write('\nSynthetic Staging review. No destination execution is claimed.\n'+JSON.stringify({reviewReference:decision.review_reference,transactionId:decision.transaction_id,agentId:agent.agent_id,action:'read_repository',target:'repository:a',purpose:'deployment_evidence_review',environment:'staging'})+'\n');
  const answer=await terminal.question('Review the exact request. To approve, type APPROVE '+decision.review_reference+'. Any other answer leaves it unapproved: ');
  if(answer.trim()!=='APPROVE '+decision.review_reference)throw Error('HUMAN_REVIEW_NOT_APPROVED');
  humanReviews.push({reviewReference:decision.review_reference,transactionId:decision.transaction_id,selection:'APPROVED',source:'INTERACTIVE_OPERATOR_EXPLICIT_INPUT',at:new Date().toISOString(),independentTechnicalReleaseApproval:false});
 } finally {terminal.close();}
};

process.env.CYBER_SENTINELS_API_KEY=apiKey;process.env.CYBER_SENTINELS_BASE_URL=origin.origin;process.env.CYBER_SENTINELS_STAGING_PROJECT_REF='agpyhygpfmppjkxwcpac';process.env.I_CONFIRM_STAGING='I_CONFIRM_STAGING';process.env.GAMMA_RUN_ATTACKS='1';delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const stdout=process.stdout.write.bind(process.stdout);const stages=[];process.stdout.write=(data)=>{const label=String(data).match(/^([A-Z_]+): /)?.[1];if(label)stages.push(label);return true;};
let passed=false;let failure=null;try{await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));passed=true;}catch(error){failure={code:/^[A-Z][A-Z0-9_]{2,79}$/.test(error?.code??'')?error.code:'SDK_JOURNEY_REJECTED',status:Number.isInteger(error?.status)?error.status:null,diagnostic:journeyFailureDiagnostic(receipts)};process.exitCode=1;}finally{process.stdout.write=stdout;globalThis.fetch=nativeFetch;delete process.env.CYBER_SENTINELS_API_KEY;delete globalThis.execution26HumanReview;delete globalThis.execution26ResumeAgent;}
fs.writeFileSync(receiptPath,JSON.stringify({sourceSha:c.sourceSha,deploymentId:c.deploymentId,exampleSourceDigest:sourceDigest,qualificationTransforms:['BIND_DESIGNATED_CUSTOMER_OWNER','REQUIRE_EXPLICIT_INTERACTIVE_HUMAN_REVIEW','OUTCOME_UNKNOWN_WITHOUT_DESTINATION_PROOF'],customerCredentialNames,serverCredentialsRequired:false,humanReviews,failure,diagnosticPath,resumeCheckpoint,status:passed?'SDK_JOURNEY_PASS_NOT_FULL_ACCEPTANCE':'FAIL',stages,requests:receipts,destinationEffects:'not established by SDK HTTP success'},null,2),{flag:'wx'});
stdout(passed?'SDK journey assertions passed; independent destination and UI evidence still required.\n':'SDK journey failed; sanitized HTTP receipt written.\n');
