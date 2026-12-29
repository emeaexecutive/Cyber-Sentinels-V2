import source from "../../config/commercial-packages.json" with { type: "json" };

export const moduleIds = ["KYA", "TENENTE", "TENENTE_SWARM", "REPLICANT", "CIPHER", "TREASURY_AML"] as const;
export type CommercialModule = typeof moduleIds[number];
export type Meter = "identity_verification" | "governed_action" | "protected_transaction" | "enhanced_investigation" | "aml_assessment";
export type CommercialPlanId = "developer" | "growth" | "business" | "enterprise";
export type CommercialPlan = {
  id: CommercialPlanId; monthlyMicroEur: number | null; annualMicroEur: number;
  activeAgents: number | null; governedActions: number | null; modules: CommercialModule[]; contractRequired: boolean;
};
export class CommercialError extends Error {
  constructor(readonly code: string, readonly status = 400) { super(code); this.name = "CommercialError"; }
}
function integer(value: unknown, nullable = false): value is number | null {
  return nullable && value === null || typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
export function validateCatalog(value: unknown) {
  const c = value as typeof source;
  if (!c || c.status !== "PROPOSED_NOT_LIVE" || c.liveChargingEnabled !== false || c.currency !== "EUR" || c.moneyUnit !== "MICRO_EUR" ||
      !/^[a-z0-9-]{1,100}$/.test(c.version) || c.billDenials !== false || c.billRetries !== false || c.billAmbiguousOutcomes !== false ||
      !Array.isArray(c.plans) || c.plans.length !== 4 || new Set(c.plans.map(p => p.id)).size !== 4 ||
      !c.plans.every(p => ["developer","growth","business","enterprise"].includes(p.id) && integer(p.monthlyMicroEur,true) && integer(p.annualMicroEur) &&
        integer(p.activeAgents,true) && integer(p.governedActions,true) && Array.isArray(p.modules) && p.modules.every(m => moduleIds.includes(m as CommercialModule))) ||
      !c.overageRangesMicroEur || typeof c.overageRangesMicroEur !== "object" ||
      !Object.values(c.overageRangesMicroEur).every(r => integer(r.min) && integer(r.max) && r.min <= r.max)) {
    throw new CommercialError("COMMERCIAL_CATALOG_INVALID");
  }
  return structuredClone(c);
}
export function catalog() { return validateCatalog(source); }
export function plan(id: string): CommercialPlan {
  const found = catalog().plans.find(p => p.id === id);
  if (!found) throw new CommercialError("COMMERCIAL_PLAN_UNKNOWN");
  return found as CommercialPlan;
}
export type ContractTerms = {
  tenantId: string; pricingVersion: string; plan: CommercialPlanId; interval: "month" | "year";
  environment: "test" | "simulation"; discountBps: number; activeAgents: number; governedActions: number;
  additionalAgents: number; additionalActions: number; modules: CommercialModule[];
  baseMicroEur: string; ratesMicroEur: Record<Meter, number>; approval: "PROPOSED" | "APPROVED_TEST";
};
export function validateTerms(terms: ContractTerms): ContractTerms {
  const p = plan(terms.plan), c = catalog();
  if (!terms.tenantId || terms.pricingVersion !== c.version || !["test","simulation"].includes(terms.environment) ||
      !["PROPOSED","APPROVED_TEST"].includes(terms.approval) || !["month","year"].includes(terms.interval) ||
      !integer(terms.discountBps) || terms.discountBps > 10000 || !/^[0-9]{1,18}$/.test(terms.baseMicroEur) ||
      ![terms.activeAgents,terms.governedActions,terms.additionalAgents,terms.additionalActions].every(x => integer(x)) ||
      !Array.isArray(terms.modules) || !terms.modules.length || !terms.modules.every(m => p.modules.includes(m)) ||
      !terms.ratesMicroEur || !Object.entries(c.overageRangesMicroEur).every(([meter,range]) => {
        const n = terms.ratesMicroEur[meter as Meter]; return integer(n) && n >= range.min && n <= range.max;
      })) throw new CommercialError("COMMERCIAL_TERMS_INVALID");
  return structuredClone(terms);
}
/** Proposal calculator only. Monthly allowances reset monthly even on annual plans. */
export function estimate(terms: ContractTerms, used: { activeAgents: number; governedActions: number; other?: Partial<Record<Meter,number>> }) {
  validateTerms(terms);
  if (!integer(used.activeAgents) || !integer(used.governedActions)) throw new CommercialError("COMMERCIAL_USAGE_INVALID");
  const actions = Math.max(0, used.governedActions - terms.governedActions - terms.additionalActions);
  const base = BigInt(terms.baseMicroEur) * BigInt(10000 - terms.discountBps) / BigInt(10000);
  let consumption = BigInt(actions) * BigInt(terms.ratesMicroEur.governed_action);
  const rows = [{ meter: "governed_action", quantity: actions, amountMicroEur: consumption.toString() }];
  for (const [meter,quantity] of Object.entries(used.other ?? {})) {
    if (meter === "governed_action" || !Object.hasOwn(terms.ratesMicroEur,meter) || !integer(quantity)) throw new CommercialError("COMMERCIAL_USAGE_INVALID");
    const amount = BigInt(quantity!) * BigInt(terms.ratesMicroEur[meter as Meter]);consumption += amount;
    rows.push({meter,quantity:quantity!,amountMicroEur:amount.toString()});
  }
  return { kind: "SIMULATION_NOT_AN_INVOICE" as const, pricingVersion: terms.pricingVersion, baseMicroEur: base.toString(),
    consumptionMicroEur: consumption.toString(), totalMicroEur: (base+consumption).toString(), rows,
    activeAgentCapacityExceeded: used.activeAgents > terms.activeAgents + terms.additionalAgents,
    activeAgentOverage: "REQUIRES_CONTRACTED_CAPACITY_RATE_NO_AUTOMATIC_CHARGE",
    liveCharging: false, tax: "NOT_MODELLED", allowancePeriod: "MONTH" };
}
