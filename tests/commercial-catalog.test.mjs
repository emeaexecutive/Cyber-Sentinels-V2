import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog,plan,validateCatalog,validateTerms,estimate} from '../lib/commercial/catalog.ts';
import {unitEconomics} from '../lib/commercial/economics.ts';
const terms=()=>({tenantId:'tenant-fixture',pricingVersion:catalog().version,plan:'growth',interval:'month',environment:'simulation',discountBps:0,activeAgents:50,governedActions:100000,additionalAgents:0,additionalActions:0,modules:['KYA','TENENTE'],baseMicroEur:'499000000',ratesMicroEur:{identity_verification:20000,governed_action:1000,protected_transaction:50000,enhanced_investigation:500000,aml_assessment:100000},approval:'PROPOSED'});
test('proposed packages and six revenue streams are central configuration and cannot enable live charging',()=>{
 const c=catalog();assert.equal(c.liveChargingEnabled,false);assert.equal(c.status,'PROPOSED_NOT_LIVE');assert.equal(c.modules.length,6);
 assert.deepEqual(c.plans.map(p=>[p.id,p.monthlyMicroEur,p.activeAgents,p.governedActions]),[['developer',99000000,10,10000],['growth',499000000,50,100000],['business',1999000000,250,1000000],['enterprise',null,null,null]]);
 assert.equal(plan('enterprise').annualMicroEur,60000000000);assert.throws(()=>plan('attacker'));
 for(const field of ['liveChargingEnabled','billDenials','billRetries','billAmbiguousOutcomes']){const bad=catalog();bad[field]=true;assert.throws(()=>validateCatalog(bad));}
});
test('catalog reads are isolated; mutated proposals cannot affect later requests',()=>{const c=catalog();c.plans[0].monthlyMicroEur=0;assert.equal(plan('developer').monthlyMicroEur,99000000);});
test('monthly allowance, integer micro-euro overage and negotiated discount are explicit',()=>{
 const t=terms();assert.equal(estimate(t,{activeAgents:50,governedActions:100000}).consumptionMicroEur,'0');
 const q=estimate({...t,discountBps:1000,additionalActions:2},{activeAgents:51,governedActions:100005});assert.equal(q.baseMicroEur,'449100000');assert.equal(q.consumptionMicroEur,'3000');assert.equal(q.totalMicroEur,'449103000');assert.equal(q.activeAgentCapacityExceeded,true);assert.equal(q.liveCharging,false);
});
test('annual subscriptions keep monthly usage allowances; enterprise capacity must be contracted',()=>{
 const t={...terms(),interval:'year',baseMicroEur:'5988000000'};assert.equal(estimate(t,{activeAgents:0,governedActions:100001}).allowancePeriod,'MONTH');
 assert.equal(estimate(t,{activeAgents:0,governedActions:100001}).consumptionMicroEur,'1000');assert.equal(plan('enterprise').contractRequired,true);
});
test('invalid module entitlements, excessive discounts, live scope and unsafe numbers fail closed',()=>{
 for(const bad of [{environment:'live'},{discountBps:10001},{activeAgents:-1},{baseMicroEur:'1.01'},{governedActions:Number.MAX_SAFE_INTEGER+1},{modules:['TREASURY_AML']},{pricingVersion:'other'}])assert.throws(()=>validateTerms({...terms(),...bad}));
 assert.throws(()=>estimate(terms(),{activeAgents:1,governedActions:2,other:{governed_action:1}}));
});
const costs=()=>({revenueMicroEur:1000000000,legitimateOutcomes:10000,infrastructureMicroEur:100000000,providerMicroEur:200000000,supportMicroEur:50000000,paymentFeeBps:150,fixedInvoiceFeeMicroEur:250000,invoices:1,billingFeeBps:0,acquisitionCostMicroEur:300000000,monthlyRevenuePerCustomerMicroEur:1000000000,monthlyChurnBps:200,provenance:'ASSUMPTIONS',evidenceRefs:[]});
test('margin scenario includes invoice-aggregated fees and never fabricates actual revenue or savings',()=>{
 const r=unitEconomics(costs());assert.equal(r.kind,'SIMULATION');assert.equal(r.costMicroEur,'365250000');assert.equal(r.grossProfitMicroEur,'634750000');assert.equal(r.costPerProtectedOutcomeMicroEur,'36525');assert.equal(r.evidenceVerification,'NOT_PERFORMED_BY_CALCULATOR');assert.match(r.pricingRecommendation,/NOT_ESTABLISHED/);
});
test('no outcomes, unknown churn and zero revenue remain undefined metrics',()=>{
 const r=unitEconomics({...costs(),revenueMicroEur:0,legitimateOutcomes:0,monthlyChurnBps:null});assert.equal(r.grossMarginBps,null);assert.equal(r.costPerProtectedOutcomeMicroEur,null);assert.equal(r.lifetimeValueScenarioMicroEur,null);
 assert.throws(()=>unitEconomics({...costs(),provenance:'VERIFIED_ACCOUNTING'}));assert.throws(()=>unitEconomics({...costs(),providerMicroEur:-1}));assert.throws(()=>unitEconomics({...costs(),provenance:'FAKE'}));
});
