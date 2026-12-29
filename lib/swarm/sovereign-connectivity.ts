import {verifyAgentMessage,type AgentMessage} from "./agent-message.ts";
import {appendSwarmEvent,type Actor,type SwarmState,type SwarmStore} from "./containment.ts";
import {evaluateAuthorityGraph,type AuthorityGraphRequest} from "../core/authority-graph.ts";
import {hashCanonical} from "../../src/lib/trust-core/hash.ts";
import type {EnforcementRequest} from "../operational-entities/native-enforcement.ts";

export const connectivityModes=["CONNECTED","RESTRICTED","QUARANTINED","INDEPENDENT","RECOVERY"] as const;
export type ConnectivityMode=typeof connectivityModes[number];
export type ConnectivityCommand={tenantId:string;swarmId:string;epoch:number;mode:ConnectivityMode;gatewayId:string;scope:string[];expiresAt:number;reason:string;evidenceRefs:string[];revocationEpoch:number};
export type ConnectivitySignature={claims:AgentMessage;signature:string};
type State={epoch:number;mode:ConnectivityMode;pending:boolean;verifiedAt:number;expiresAt:number;scope:string[];gatewayId:string;commandDigest:string;revocationEpoch:number};
type Document=SwarmState&{sovereignConnectivity?:Record<string,State>};
type GatewayObservation={commandDigest:string;gatewayId:string;applied:boolean;terminal:boolean;externalIntegrationsDisabled:boolean;evidenceRef:string};
export type ConnectivityDependencies={
 attachment:{tenantId:string;swarmId:string;workflowId:string};store:SwarmStore;now():number;
 // Existing authenticated owner/authority source, never caller supplied claims.
 principal(proof:string):Promise<{actor:Actor;enrolledPublicKey:string}|null>;
 authority(command:ConnectivityCommand,actorId:string):Promise<AuthorityGraphRequest>;
 verificationPolicyTrusted(tenantId:string):Promise<boolean>;
 reconstruction(command:ConnectivityCommand):Promise<{verified:boolean;readOnly:boolean;commandDigest:string;evidenceRef:string}>;
 revocationEpoch(tenantId:string):Promise<number|null>;
 gateway:{id:string;syntheticOnly:true;apply(command:ConnectivityCommand):Promise<GatewayObservation>;observe?(command:ConnectivityCommand):Promise<GatewayObservation>;verify(observation:GatewayObservation,command:ConnectivityCommand):Promise<boolean>};
};
/** Candidate-only restrictive layer. No host routing, policy or credential mutation ports. */
export class SovereignConnectivity {
 constructor(private readonly deps:ConnectivityDependencies){}
 private async signer(tenant:string,proof:string,signed:ConnectivitySignature,command:ConnectivityCommand,permission:string){
  if(tenant!==this.deps.attachment.tenantId||command.swarmId!==this.deps.attachment.swarmId||!await this.deps.verificationPolicyTrusted(tenant))throw Error("SOVEREIGN_CIPHER_OR_ATTACHMENT_DENIED");
  const principal=await this.deps.principal(proof),now=this.deps.now(),c=signed.claims;
  if(!principal||principal.actor.tenantId!==tenant||principal.actor.kind!=="human"||principal.actor.controlledBy.length||principal.actor.expiresAt<=now||!Number.isSafeInteger(principal.actor.credentialVersion)||principal.actor.credentialVersion!<1||!principal.actor.permissions.includes(permission)||
   c.tenantId!==tenant||c.swarmId!==command.swarmId||c.senderId!==principal.actor.id||c.recipientId!=="TENENTE_SWARM"||c.audience!=="cyber-sentinels:sovereign-connectivity:v1"||c.credentialVersion!==principal.actor.credentialVersion||
   !verifyAgentMessage(c,signed.signature,command,principal.enrolledPublicKey,now))throw Error("SOVEREIGN_TRANSITION_AUTHORITY_DENIED");
  const graph=await this.deps.authority(command,principal.actor.id);
  if(graph.workflowId!==this.deps.attachment.workflowId||graph.tenantId!==tenant||graph.subjectId!==principal.actor.id||graph.action!=="CONNECTIVITY_TRANSITION"||graph.purpose!=="SOVEREIGN_RESILIENCE"||graph.resource!==command.swarmId||graph.evaluatedAt!==new Date(now).toISOString()||
   hashCanonical({scope:[...(graph.requestedScope??[])].sort()})!==hashCanonical({scope:[...command.scope].sort()})||!evaluateAuthorityGraph(graph).valid)throw Error("SOVEREIGN_TENENTE_SCOPE_DENIED");
  return {...principal.actor,verificationKeyFingerprint:hashCanonical({publicKey:principal.enrolledPublicKey}),authorityReference:evaluateAuthorityGraph(graph).authorityReference};
 }
 async transition(command:ConnectivityCommand,issuer:{proof:string;signed:ConnectivitySignature},reviewer?:{proof:string;signed:ConnectivitySignature}){
  const now=this.deps.now();
  if(command.tenantId!==this.deps.attachment.tenantId||command.swarmId!==this.deps.attachment.swarmId||!["__proto__","constructor","prototype"].every(v=>command.swarmId!==v)||!connectivityModes.includes(command.mode)||!Number.isSafeInteger(command.epoch)||command.epoch<0||!command.swarmId||!command.reason.trim()||command.reason.length>1000||!command.evidenceRefs.length||command.evidenceRefs.length>32||command.evidenceRefs.some(r=>typeof r!=="string"||r.length>240)||
   !Number.isSafeInteger(command.expiresAt)||command.expiresAt<=now||command.expiresAt>now+300000||!Array.isArray(command.scope)||command.scope.length>64||
   command.scope.some(s=>!/^resource:[A-Za-z0-9_.:/-]{1,160}$/.test(s))||command.gatewayId!==this.deps.gateway.id||this.deps.gateway.syntheticOnly!==true)throw Error("SOVEREIGN_TRANSITION_SCOPE_INVALID");
  const reopening=command.mode!=="QUARANTINED",permission=reopening?"swarm:restore":"swarm:contain";
  const owner=await this.signer(command.tenantId,issuer.proof,issuer.signed,command,permission);
  let reviewKey:string|null=null;
  if(reopening){if(!reviewer)throw Error("SOVEREIGN_INDEPENDENT_REVIEW_REQUIRED");const human=await this.signer(command.tenantId,reviewer.proof,reviewer.signed,command,permission);if(human.id===owner.id)throw Error("SOVEREIGN_INDEPENDENT_REVIEW_REQUIRED");reviewKey=human.verificationKeyFingerprint;}
  const currentRevocation=await this.deps.revocationEpoch(command.tenantId);
  if(currentRevocation===null||currentRevocation!==command.revocationEpoch)throw Error("SOVEREIGN_CURRENT_REVOCATION_REQUIRED");
  const digest=hashCanonical(command);
  const reconstruction=reopening?await this.deps.reconstruction(command):null;
  if(reopening&&(!reconstruction?.verified||!reconstruction.readOnly||reconstruction.commandDigest!==digest||!reconstruction.evidenceRef))throw Error("SOVEREIGN_REPLICANT_RECONSTRUCTION_REQUIRED");
  await this.deps.store.transact(command.tenantId,document=>{
   const state=document as Document,prior=state.sovereignConnectivity?.[command.swarmId];
   if(prior?.pending||command.epoch!==(prior?.epoch??0)||!Object.hasOwn(state.collectives,command.swarmId))throw Error("SOVEREIGN_EPOCH_OR_PENDING_CONFLICT");
   state.sovereignConnectivity??={};state.sovereignConnectivity[command.swarmId]={epoch:command.epoch+1,mode:"QUARANTINED",pending:true,verifiedAt:now,expiresAt:command.expiresAt,scope:[],gatewayId:command.gatewayId,commandDigest:digest,revocationEpoch:command.revocationEpoch};
   appendSwarmEvent(state,now,"SOVEREIGN_TRANSITION_INTENT",owner.id,command.swarmId,{commandDigest:digest,targetMode:command.mode,command:structuredClone(command),signedApprovals:[issuer.signed,...(reopening&&reviewer?[reviewer.signed]:[])],verificationKeyFingerprints:[owner.verificationKeyFingerprint,...(reviewKey?[reviewKey]:[])],authorityReference:owner.authorityReference,reconstruction,evidenceRefs:command.evidenceRefs});
  });
  try{
   const observation=await this.deps.gateway.apply(command);
   if(JSON.stringify(observation).length>65536||!observation.terminal||!observation.applied||observation.commandDigest!==digest||observation.gatewayId!==command.gatewayId||!observation.evidenceRef||
    (["QUARANTINED","INDEPENDENT","RECOVERY"].includes(command.mode)&&!observation.externalIntegrationsDisabled)||!await this.deps.gateway.verify(observation,command))throw Error("SOVEREIGN_GATEWAY_OUTCOME_UNVERIFIED");
   // Recheck current human credentials and TENENTE authority after adapter I/O.
   await this.signer(command.tenantId,issuer.proof,issuer.signed,command,permission);
   if(reopening&&reviewer)await this.signer(command.tenantId,reviewer.proof,reviewer.signed,command,permission);
   if(await this.deps.revocationEpoch(command.tenantId)!==command.revocationEpoch||this.deps.now()>=command.expiresAt)throw Error("SOVEREIGN_AUTHORITY_CHANGED_IN_FLIGHT");
   const finalReconstruction=reopening?await this.deps.reconstruction(command):null;
   if(reopening&&(!finalReconstruction?.verified||!finalReconstruction.readOnly||finalReconstruction.commandDigest!==digest))throw Error("SOVEREIGN_RECONSTRUCTION_CHANGED_IN_FLIGHT");
   return await this.deps.store.transact(command.tenantId,document=>{
    const state=document as Document,prior=state.sovereignConnectivity?.[command.swarmId];
    if(!prior?.pending||prior.commandDigest!==digest)throw Error("SOVEREIGN_TRANSITION_CONFLICT");
    state.sovereignConnectivity![command.swarmId]={...prior,mode:command.mode,pending:false,verifiedAt:this.deps.now(),scope:[...command.scope]};
    return appendSwarmEvent(state,this.deps.now(),"SOVEREIGN_TRANSITION_VERIFIED",owner.id,command.swarmId,{commandDigest:digest,mode:command.mode,reconstruction:finalReconstruction,gatewayEvidence:observation.evidenceRef,gatewayObservation:structuredClone(observation),syntheticOnly:true,physicalIsolationProven:false});
   });
  }catch{return {status:"UNKNOWN_QUARANTINED_NO_AUTOMATIC_RETRY",commandDigest:digest,physicalIsolationProven:false};}
 }
 /** Supported read-only reconciliation; never calls gateway.apply or reconnects. */
 async reconcilePending(command:ConnectivityCommand,issuer:{proof:string;signed:ConnectivitySignature},reviewer:{proof:string;signed:ConnectivitySignature}){
  const owner=await this.signer(command.tenantId,issuer.proof,issuer.signed,command,"swarm:restore"),human=await this.signer(command.tenantId,reviewer.proof,reviewer.signed,command,"swarm:restore");
  if(owner.id===human.id||!this.deps.gateway.observe)throw Error("SOVEREIGN_INDEPENDENT_RECONCILIATION_REQUIRED");
  const digest=hashCanonical(command),prior=await this.deps.store.transact(command.tenantId,s=>(s as Document).sovereignConnectivity?.[command.swarmId]??null);
  if(!prior?.pending||prior.commandDigest!==digest)throw Error("SOVEREIGN_NO_MATCHING_PENDING_TRANSITION");
  const observation=await this.deps.gateway.observe(command);
  if(!observation.terminal||observation.commandDigest!==digest||observation.gatewayId!==this.deps.gateway.id||!observation.evidenceRef||!await this.deps.gateway.verify(observation,command))throw Error("SOVEREIGN_GATEWAY_OUTCOME_UNVERIFIED");
  return this.deps.store.transact(command.tenantId,document=>{
   const state=document as Document,current=state.sovereignConnectivity?.[command.swarmId];
   if(!current?.pending||current.commandDigest!==digest)throw Error("SOVEREIGN_TRANSITION_CONFLICT");
   state.sovereignConnectivity![command.swarmId]={...current,mode:"QUARANTINED",pending:false,scope:[],verifiedAt:this.deps.now()};
   return appendSwarmEvent(state,this.deps.now(),"SOVEREIGN_PENDING_RECONCILED_QUARANTINED",owner.id,command.swarmId,{commandDigest:digest,observation:structuredClone(observation),signedReconciliationApprovals:[issuer.signed,reviewer.signed],reconnected:false,adapterRetried:false});
  });
 }
 async evaluate(tenantId:string,resource:string,operation:"READ"|"LOCAL_WRITE"|"EXTERNAL_EFFECT"|"FINANCIAL",context:{swarmId:string;authorityFresh:boolean;authorityRevoked:boolean;providerTrusted:boolean;recoveryTargetVerified:boolean}){
  const trusted=await this.deps.verificationPolicyTrusted(tenantId),epoch=await this.deps.revocationEpoch(tenantId),state=await this.deps.store.transact(tenantId,s=>(s as Document).sovereignConnectivity?.[this.deps.attachment.swarmId]??null);
  let allowed=trusted&&tenantId===this.deps.attachment.tenantId&&context.swarmId===this.deps.attachment.swarmId&&!!state&&!state.pending&&state.expiresAt>this.deps.now()&&this.deps.now()>=state.verifiedAt&&epoch!==null&&state.revocationEpoch===epoch&&context.authorityFresh&&!context.authorityRevoked&&context.providerTrusted&&state.scope.includes(resource);
  if(!["READ","LOCAL_WRITE","EXTERNAL_EFFECT","FINANCIAL"].includes(operation))allowed=false;
  if(allowed&&state){
   if(state.mode==="QUARANTINED")allowed=operation==="READ";
   if(state.mode==="INDEPENDENT")allowed=operation==="READ"||operation==="LOCAL_WRITE";
   if(state.mode==="RECOVERY")allowed=context.recoveryTargetVerified&&(operation==="READ"||operation==="LOCAL_WRITE");
   // This fixture profile never permits real financial effects in any mode.
   if(operation==="FINANCIAL")allowed=false;
  }
  return {allowed,reasonCodes:allowed?[]:["SOVEREIGN_MODE_OR_CURRENT_AUTHORITY_DENIED"],mode:state?.mode??"QUARANTINED",operationalAuthorityGranted:false,physicalIsolationProven:false};
 }
}
/** Compose with the existing native guard at both admission and dispatch. No ALLOW substitution. */
export function sovereignNativeGuard(existing:{admit(r:EnforcementRequest):Promise<{allowed:boolean;reasonCodes:string[]}>;dispatch(r:EnforcementRequest):Promise<{allowed:boolean;reasonCodes:string[]}>},check:(r:EnforcementRequest)=>Promise<{allowed:boolean;reasonCodes:string[]}>){
 async function checked(kind:"admit"|"dispatch",r:EnforcementRequest){
  const before=await check(r);if(!before.allowed)return before;
  const original=await existing[kind](r);if(!original.allowed)return original;
  const after=await check(r);return after.allowed?original:after;
 }
 return {admit:(r:EnforcementRequest)=>checked("admit",r),dispatch:(r:EnforcementRequest)=>checked("dispatch",r)};
}
