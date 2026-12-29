export type VerificationObservation={role:"CLASSICAL"|"POST_QUANTUM";algorithm:string;keyId:string;rootId:string;verified:boolean;implementationRef:string};
export type ReviewedVerificationPolicy={id:string;reviewed:boolean;requiredRoles:("CLASSICAL"|"POST_QUANTUM")[];allowedAlgorithms:string[];untrustedAlgorithms:string[];retiredKeys:string[];independentRootsRequired:boolean};
/** Review of trusted verifier outputs only; not a new signature or KEM construction.
 * No operational ALLOW, key rotation, crypto negotiation or policy activation ports.
 */
export function assessVerificationResilience(policy:ReviewedVerificationPolicy,observations:VerificationObservation[],historical?:{independentTimestampVerified:boolean;archivePolicyId:string;originalBytesPreserved:boolean}){
 const reasons:string[]=[];
 if(!policy.reviewed||!policy.id||!policy.requiredRoles.length||new Set(policy.requiredRoles).size!==policy.requiredRoles.length)reasons.push("REVIEWED_IMMUTABLE_POLICY_REQUIRED");
 for(const role of policy.requiredRoles){
  const proofs=observations.filter(o=>o.role===role);
  if(proofs.length!==1)reasons.push("REQUIRED_ROLE_MISSING_OR_AMBIGUOUS:"+role);
  for(const p of proofs){
   if(!p.verified||!p.implementationRef||!p.keyId||!p.rootId)reasons.push("VERIFICATION_NOT_ESTABLISHED:"+role);
   if(!policy.allowedAlgorithms.includes(p.algorithm))reasons.push("ALGORITHM_DOWNGRADE_OR_UNAPPROVED:"+role);
   if(policy.untrustedAlgorithms.includes(p.algorithm))reasons.push("ALGORITHM_DECLARED_UNTRUSTWORTHY:"+role);
   if(policy.retiredKeys.includes(p.keyId))reasons.push("KEY_RETIRED_OR_COMPROMISED:"+role);
  }
 }
 if(policy.independentRootsRequired&&new Set(observations.map(p=>p.rootId)).size!==policy.requiredRoles.length)reasons.push("INDEPENDENT_ROOTS_NOT_ESTABLISHED");
 if(historical&&(!historical.independentTimestampVerified||!historical.originalBytesPreserved||historical.archivePolicyId!==policy.id))reasons.push("HISTORICAL_INTEGRITY_INDETERMINATE");
 return {status:reasons.length?(historical?"INDETERMINATE_REVIEW_REQUIRED":"REJECTED"):"VERIFIER_POLICY_SATISFIED",reasons,readOnly:true,operationalAuthorityGranted:false,algorithmHardnessAssessed:false,modelWeightTraining:false};
}
