import {catalog,type CommercialModule} from "./catalog.ts";
/** Billing features only; this output is never an operational permission grant. */
export function deriveCommercialEntitlements(contract:{approval:string;environment:string;terms:Record<string,unknown>}|null,subscription:{status:string;price_id?:string|null}|undefined){
 const closed={modules:[] as CommercialModule[],operationalAuthorityGranted:false,credentialRenewalAllowed:false};
 if(!contract||contract.approval!=="APPROVED_TEST"||contract.environment!=="test")return {...closed,status:"PROPOSED_NOT_ACTIVATED"};
 if(!subscription||!["active","trialing"].includes(subscription.status))return {...closed,status:"SUSPENDED_OR_UNVERIFIED_BILLING"};
 const prices=contract.terms.approvedStripePriceIds;
 if(!Array.isArray(prices)||!subscription.price_id||!prices.includes(subscription.price_id))return {...closed,status:"APPROVED_PRICE_BINDING_REQUIRED"};
 const modules=contract.terms.modules;
 if(!Array.isArray(modules)||!modules.every(v=>catalog().modules.includes(v)))return {...closed,status:"CONTRACT_ENTITLEMENTS_INVALID"};
 return {...closed,modules:[...new Set(modules)] as CommercialModule[],status:"ACTIVE_TEST_COMMERCIAL_FEATURES"};
}
