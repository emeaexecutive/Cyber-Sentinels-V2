import crypto from 'node:crypto';
const owner='13e7c241-e918-4bd5-96a2-e6f83a97d757',tenant='04d9e415-235b-4e73-b394-4c856a3e51d4',client='b9908571-ae5e-4ead-b5d1-42fa82cb595f';
const agentId='agent:1db080b2-c27c-4b11-853b-6e23e983b43f',orphanCredentialId='98d8e319-d186-409b-b13c-919cf84f01e2';
export const priorFailureSha256='57ee1b0ead02e42d8c37b348ce2927e0c45ed166b70e881acbf0d5f054ae12ba';
export function verifyResumeCheckpoint(context,priorBytes,reconciliation){
 if(context.ownerId!==owner||context.tenantId!==tenant||context.clientId!==client||context.resume?.agentId!==agentId)throw Error('RESUME_DESIGNATED_BINDING_REQUIRED');
 if(crypto.createHash('sha256').update(priorBytes).digest('hex')!==priorFailureSha256)throw Error('RESUME_ORIGINAL_RECEIPT_DIGEST_MISMATCH');
 const prior=JSON.parse(priorBytes);const registered=prior.requests?.find(r=>r.path==='/api/v1/agents'&&r.method==='POST'&&r.status===201);
 const failed=prior.requests?.at(-1);
 if(prior.status!=='FAIL'||prior.sourceSha!=='3f01d4dfb8d8836782dcdfa4bc8b93715c428139'||registered?.responseSummary?.agent_id!==agentId||failed?.status!==503||failed?.path!=='/api/v1/agents/'+encodeURIComponent(agentId)+'/credentials'||prior.humanReviews?.length)throw Error('RESUME_FAILED_STAGE_MISMATCH');
 if(reconciliation?.tenantId!==tenant||reconciliation.ownerId!==owner||reconciliation.clientId!==client||reconciliation.agentId!==agentId||reconciliation.credentialId!==orphanCredentialId||reconciliation.credentialStatus!=='REVOKED'||reconciliation.method!=='SUPPORTED_AUTHENTICATED_OWNER_REVOCATION'||reconciliation.priorFailureSha256!==priorFailureSha256||reconciliation.databaseReadbackVerified!==true||!Number.isFinite(Date.parse(reconciliation.observedAt)))throw Error('RESUME_SUPPORTED_REVOCATION_READBACK_REQUIRED');
 return {agentId,orphanCredentialId,priorFailureSha256,previousStages:prior.stages,reconciledState:'ORPHAN_CREDENTIAL_REVOKED',reconciliationObservedAt:reconciliation.observedAt};
}
export function prepareResumeSource(source){const a=source.indexOf('const agent = await timed("registration",'),z=source.indexOf('mark("REGISTERED",',a);if(a<0||z<a||source.indexOf('const agent = await timed("registration",',a+1)!==-1)throw Error('RESUME_REVIEWED_SOURCE_SHAPE_CHANGED');return source.slice(0,a)+'const agent = await globalThis.execution26ResumeAgent(cs);\n'+source.slice(z).replace('mark("REGISTERED",','mark("RESUMED_EXISTING_AGENT",');}
export async function resolveResumedAgent(cs,context,checkpoint){const agent=await cs.agents.get(checkpoint.agentId);if(agent.agent_id!==checkpoint.agentId||agent.operational_entity_id!==checkpoint.agentId||agent.accountable_owner_reference!==context.ownerId||agent.entity_type!=='AI_AGENT')throw Error('RESUME_LIVE_AGENT_BINDING_MISMATCH');return {...agent,manifest_context:{enterprise_id:context.tenantId,accountable_owner_id:context.ownerId}};}
