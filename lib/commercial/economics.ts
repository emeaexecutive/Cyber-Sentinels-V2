import { CommercialError } from "./catalog.ts";
export type CostInputs = {
  revenueMicroEur:number;legitimateOutcomes:number;infrastructureMicroEur:number;providerMicroEur:number;
  supportMicroEur:number;paymentFeeBps:number;fixedInvoiceFeeMicroEur:number;invoices:number;billingFeeBps:number;
  acquisitionCostMicroEur:number|null;monthlyRevenuePerCustomerMicroEur:number;monthlyChurnBps:number|null;
  provenance:"ASSUMPTIONS"|"VERIFIED_ACCOUNTING";evidenceRefs:string[];
};
/** No inference of savings, ROI, SLA, true revenue or provider cost from tests. */
export function unitEconomics(input:CostInputs) {
  if(!["ASSUMPTIONS","VERIFIED_ACCOUNTING"].includes(input.provenance)||!Array.isArray(input.evidenceRefs)||input.evidenceRefs.some(v=>typeof v!=="string"||v.length>1000))throw new CommercialError("COST_INPUT_INVALID");
  for(const [key,value] of Object.entries(input)){
    if(["provenance","evidenceRefs"].includes(key)||value===null)continue;
    if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw new CommercialError("COST_INPUT_INVALID");
  }
  if(input.paymentFeeBps>10000||input.billingFeeBps>10000||input.monthlyChurnBps!==null&&input.monthlyChurnBps>10000)throw new CommercialError("COST_INPUT_INVALID");
  if(input.provenance==="VERIFIED_ACCOUNTING"&&!input.evidenceRefs.length)throw new CommercialError("ACCOUNTING_EVIDENCE_REQUIRED");
  const revenue=BigInt(input.revenueMicroEur), fees=revenue*BigInt(input.paymentFeeBps+input.billingFeeBps)/BigInt(10000)+BigInt(input.invoices)*BigInt(input.fixedInvoiceFeeMicroEur);
  const costs=BigInt(input.infrastructureMicroEur)+BigInt(input.providerMicroEur)+BigInt(input.supportMicroEur)+fees;
  const profit=revenue-costs,marginBps=revenue===BigInt(0)?null:Number(profit*BigInt(10000)/revenue);
  // Simple steady-state scenario, not an asserted customer lifetime or valuation.
  const ltv=input.monthlyChurnBps&&marginBps!==null?BigInt(input.monthlyRevenuePerCustomerMicroEur)*BigInt(Math.max(0,marginBps))/BigInt(input.monthlyChurnBps):null;
  return {kind:input.provenance==="ASSUMPTIONS"?"SIMULATION":"ACCOUNTING_INPUT_MODEL",evidenceVerification:"NOT_PERFORMED_BY_CALCULATOR",revenueMicroEur:revenue.toString(),costMicroEur:costs.toString(),
    grossProfitMicroEur:profit.toString(),grossMarginBps:marginBps,costPerProtectedOutcomeMicroEur:input.legitimateOutcomes? (costs/BigInt(input.legitimateOutcomes)).toString():null,
    lifetimeValueScenarioMicroEur:ltv?.toString()??null,acquisitionCostMicroEur:input.acquisitionCostMicroEur?.toString()??null,
    pricingRecommendation:"NOT_ESTABLISHED_BY_CALCULATOR_REQUIRES_VERIFIED_COSTS_AND_COMMERCIAL_APPROVAL",
    evidenceRefs:input.evidenceRefs,limitations:["No customer savings established","No provider independence established","Taxes and contract-specific costs require separate inputs"]};
}
