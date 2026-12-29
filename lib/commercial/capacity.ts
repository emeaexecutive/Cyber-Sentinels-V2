import {CommercialError,type ContractTerms} from "./catalog.ts";
/** Commercial capacity is not runtime authority and cannot renew/revoke an agent. */
export function evaluateCommercialCapacity(current:{status:"AVAILABLE"|"UNAVAILABLE";count:number|null},terms:Pick<ContractTerms,"activeAgents"|"additionalAgents">){
 if(![terms.activeAgents,terms.additionalAgents].every(n=>Number.isSafeInteger(n)&&n>=0))throw new CommercialError("COMMERCIAL_CAPACITY_INVALID");
 if(current.status!=="AVAILABLE"||current.count===null)return {status:"UNAVAILABLE",remaining:null,operationalAuthorityGranted:false,agentPolicyChanged:false};
 if(!Number.isSafeInteger(current.count)||current.count<0)throw new CommercialError("COMMERCIAL_CAPACITY_INVALID");
 const allowed=terms.activeAgents+terms.additionalAgents;if(!Number.isSafeInteger(allowed))throw new CommercialError("COMMERCIAL_CAPACITY_INVALID");
 return {status:current.count>allowed?"ADDITIONAL_CONTRACTED_CAPACITY_REQUIRED":"WITHIN_CONTRACT",remaining:Math.max(0,allowed-current.count),operationalAuthorityGranted:false,agentPolicyChanged:false};
}
