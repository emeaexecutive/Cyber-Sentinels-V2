import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as catalogModule from '../lib/commercial/catalog.ts';
import * as entitlementModule from '../lib/commercial/entitlements.ts';
import * as projectionModule from '../lib/commercial/stripe-projection.ts';
function load(path,dependencies){const output=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;const mod={exports:{}};new Function('require','module','exports',output)(id=>{assert.ok(id in dependencies,'Unexpected dependency '+id);return dependencies[id];},mod,mod.exports);return mod.exports;}
import {projectStripeTestEvent as project} from '../lib/commercial/stripe-projection.ts';
import {deriveCommercialEntitlements as entitlements} from '../lib/commercial/entitlements.ts';
import {evaluateCommercialCapacity as capacity} from '../lib/commercial/capacity.ts';
import {CommercialSessionClient} from '../packages/cyber-sentinels-sdk/src/commercial.ts';
const event=(type,object)=>({id:'evt_fixture',type,livemode:false,created:1800000000,data:{object}});
const price=(interval='month',amount=9900)=>({id:'price_fixture',livemode:false,currency:'eur',unit_amount:amount,recurring:{interval,interval_count:1,usage_type:'licensed'}});
const sub=items=>({id:'sub_fixture',customer:'cus_fixture',status:'active',items:{data:items.map(p=>({price:p,quantity:1}))}});
test('verified-event projection rejects live mode, foreign accounts and unsupported currencies',()=>{
 const e=event('invoice.paid',{id:'in_fixture',customer:'cus_fixture',currency:'eur',total:9900,amount_paid:9900,status:'paid'});
 assert.equal(project(e,'acct_fixture').paidMicroEur,'99000000');
 assert.throws(()=>project({...e,livemode:true},'acct_fixture'),/LIVE/);
 assert.throws(()=>project({...e,account:'acct_foreign'},'acct_fixture'),/ACCOUNT_MISMATCH/);
 assert.throws(()=>project({...e,data:{object:{...e.data.object,currency:'usd'}}},'acct_fixture'),/CURRENCY/);
});
test('fixed MRR handles monthly, annual and mixed items without including metered usage twice',()=>{
 const annual=project(event('customer.subscription.created',sub([price('year',118800)])),'acct_fixture');
 assert.equal(annual.interval,'year');assert.equal(annual.amountMicroEur,'1188000000');
 const meter={...price(),id:'price_meter',recurring:{...price().recurring,usage_type:'metered'}};
 const mixed=project(event('customer.subscription.updated',sub([price(),price('year',118800),meter])),'acct_fixture');
 assert.equal(mixed.interval,'month');assert.equal(mixed.amountMicroEur,'198000000');assert.deepEqual(mixed.meteredPriceIds,['price_meter']);
});
test('refunds require invoice binding; linked credit and refund share one accounting identifier',()=>{
 const refund={id:'re_fixture',currency:'eur',status:'succeeded',amount:500};
 assert.throws(()=>project(event('refund.created',refund),'acct_fixture'),/STRIPE_SHAPE|BINDING/);
 const projected=project(event('refund.created',refund),'acct_fixture',{customerId:'cus_fixture',invoiceId:'in_fixture'});
 const linked=project(event('credit_note.created',{id:'cn_fixture',customer:'cus_fixture',invoice:'in_fixture',currency:'eur',amount:500,refunds:[{refund:'re_fixture',amount_refunded:500}]}),'acct_fixture');
 assert.equal(projected.objectId,linked.objectId);assert.equal(linked.adjustmentKind,'refund');
 assert.equal(project(event('refund.updated',{...refund,customer:'cus_fixture',status:'pending'}),'acct_fixture'),null);
 assert.equal(project(event('credit_note.voided',{id:'cn_fixture',customer:'cus_fixture',invoice:'in_fixture',currency:'eur'}),'acct_fixture').kind,'void_credit');
});
test('commercial entitlements fail closed and never grant operational authority or credential renewal',()=>{
 const c={approval:'APPROVED_TEST',environment:'test',terms:{modules:['KYA','TENENTE'],approvedStripePriceIds:['price_fixture']}};
 assert.deepEqual(entitlements(c,{status:'active',price_id:'price_fixture'}).modules,['KYA','TENENTE']);
 for(const s of ['past_due','canceled','unpaid'])assert.deepEqual(entitlements(c,{status:s,price_id:'price_fixture'}).modules,[]);
 for(const value of [entitlements(null),entitlements(c,{status:'active',price_id:'price_foreign'})]){assert.deepEqual(value.modules,[]);assert.equal(value.operationalAuthorityGranted,false);assert.equal(value.credentialRenewalAllowed,false);}
 assert.equal(capacity({status:'UNAVAILABLE',count:null},{activeAgents:10,additionalAgents:0}).remaining,null);
 assert.equal(capacity({status:'AVAILABLE',count:11},{activeAgents:10,additionalAgents:0}).status,'ADDITIONAL_CONTRACTED_CAPACITY_REQUIRED');
});
test('SDK uses existing owner session, no operational key, and refuses auth redirects and malformed origins',async()=>{
 let call;const client=new CommercialSessionClient({baseUrl:'https://acceptance.example',fetch:async(url,init)=>{call={url,init};return Response.json({ok:true});}});
 await client.testCheckout({plan:'developer',interval:'month',requestId:'fixture'});
 assert.equal(call.init.credentials,'same-origin');assert.equal(call.init.redirect,'error');assert.equal(call.init.headers.authorization,undefined);assert.equal(call.init.cache,'no-store');
 for(const url of ['http://remote.example','https://user:pass@example.com','https://example.com/path'])assert.throws(()=>new CommercialSessionClient({baseUrl:url}));
 const login=new CommercialSessionClient({baseUrl:'https://acceptance.example',fetch:async()=>new Response('<html>login</html>',{headers:{'content-type':'text/html'}})});
 await assert.rejects(login.summary(),/COMMERCIAL_SESSION_REQUIRED/);
});

let user={id:'owner'},role='owner',workspaceOwner='owner',workspaceError=null,serviceCalls=0;
const client={auth:{getUser:async()=>({data:{user},error:null})},from:table=>({select:()=>({eq(){return this;},maybeSingle:async()=>table==='trust_workspaces'?{data:{created_by:workspaceOwner},error:workspaceError}:{data:{role},error:null}})}),rpc:async()=>({data:null,error:{message:'unconfigured'}})};
const server=load('lib/commercial/server.ts',{'server-only':{},'../supabase/server':{createClient:async()=>client},'../supabase/service-role':{createServiceRoleClient:()=>{serviceCalls++;throw Error('UNEXPECTED_SERVICE_ACCESS');}},'../trust-transaction/server':{resolveSessionTenant:async()=>({id:'tenant_fixture'})},'../identity-signals/enterprise-context':{resolveIdentityEnterprise:async()=>{throw Object.assign(Error('FOREIGN_TENANT'),{status:403});}},'./catalog':catalogModule,'./entitlements':entitlementModule});
test('customer summary uses owner/admin and tenant RLS; anonymous, reader and foreign tenant cannot reach service access',async()=>{
 assert.equal((await server.requireCommercialTenant()).tenantId,'tenant_fixture');
 workspaceOwner='other';role='reader';await assert.rejects(server.requireCommercialTenant(),/OWNER_OR_ADMIN/);
 role='admin';assert.equal((await server.requireCommercialTenant()).user.id,'owner');
 user=null;await assert.rejects(server.requireCommercialTenant(),/AUTHENTICATION_REQUIRED/);user={id:'owner'};
 await assert.rejects(server.requireCommercialTenant(new Request('https://acceptance.example',{headers:{'x-enterprise-id':'foreign'}})),/FOREIGN_TENANT/);
 assert.equal((await server.customerCommercialSummary(client,'tenant_fixture')).availability,'UNAVAILABLE');assert.equal(serviceCalls,0);
});
test('billing mutations require exact same origin and bounded JSON',async()=>{
 assert.throws(()=>server.commercialRequestOrigin(new Request('https://acceptance.example/api',{headers:{origin:'https://foreign.example'}})),/SAME_ORIGIN/);
 assert.equal(server.commercialRequestOrigin(new Request('https://acceptance.example/api',{headers:{origin:'https://acceptance.example'}})),'https://acceptance.example');
 await assert.rejects(server.commercialBody(new Request('https://acceptance.example',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(8193)})),/BODY_TOO_LARGE/);
 await assert.rejects(server.commercialBody(new Request('https://acceptance.example',{method:'POST',headers:{'content-type':'application/json'},body:'[]'})),/INVALID_JSON/);
});

let reservation={id:'reservation_fixture',duplicate:false,state:'RESERVED',customerId:'cus_fixture',accountId:'acct_fixture',priceId:'price_fixture',amountMicroEur:'99000000',interval:'month'},providerCalls=0,updates=[];
const chain={eq(){return this;},then(resolve){return Promise.resolve({error:null}).then(resolve);}};
const billingDb={rpc:async()=>({data:reservation,error:null}),from:()=>({update:value=>{updates.push(value);return chain;}})};
const stripe={accounts:{retrieveCurrent:async()=>({id:'acct_fixture'})},prices:{retrieve:async()=>({...price(),active:true})},customers:{retrieve:async()=>({id:'cus_fixture',livemode:false})},checkout:{sessions:{create:async(body,options)=>{providerCalls++;assert.equal(body.customer,'cus_fixture');assert.equal(body.line_items[0].price,'price_fixture');assert.equal(options.idempotencyKey,'cs-checkout-reservation_fixture');return {id:'cs_fixture',livemode:false,url:'https://checkout.stripe.com/c/pay/fixture'};}}}};
const checkout=load('lib/commercial/checkout.ts',{'server-only':{},'../billing/stripe':{createStripeClient:()=>stripe},'../supabase/service-role':{createServiceRoleClient:()=>billingDb},'./catalog':catalogModule});
test('test checkout is off by default, blocks Production and client-supplied prices',async()=>{
 delete process.env.COMMERCIAL_TEST_ENABLED;
 const args=['tenant_fixture','owner',{plan:'developer',interval:'month',requestId:'fixture'},'https://acceptance.example'];
 await assert.rejects(checkout.commercialTestCheckout(...args),/NOT_ACTIVATED/);
 process.env.COMMERCIAL_TEST_ENABLED='YES';process.env.VERCEL_ENV='production';await assert.rejects(checkout.commercialTestCheckout(...args),/PRODUCTION/);process.env.VERCEL_ENV='preview';
 await assert.rejects(checkout.commercialTestCheckout(args[0],args[1],{...args[2],price:'price_attacker'},args[3]),/INPUT_INVALID/);assert.equal(providerCalls,0);
 const result=await checkout.commercialTestCheckout(...args);assert.equal(result.environment,'test');assert.equal(providerCalls,1);assert.equal(updates[0].state,'READY');
 reservation={...reservation,duplicate:true,state:'READY',url:result.url};await checkout.commercialTestCheckout(...args);assert.equal(providerCalls,1);
 reservation={...reservation,state:'UNKNOWN'};await assert.rejects(checkout.commercialTestCheckout(...args),/NO_NEW_SESSION/);assert.equal(providerCalls,1);
 delete process.env.COMMERCIAL_TEST_ENABLED;delete process.env.VERCEL_ENV;
});

let intake={reserved:true},handled={handled:false},legacyWrites=0,finished=[],eventInput=event('customer.subscription.updated',{...sub([price()]),metadata:{commercial_checkout_attempt:'attempt_fixture'}});
const webhook=load('app/api/stripe/webhook/route.ts',{'next/server':{NextResponse:{json:(body,init)=>Response.json(body,init)}},'@/lib/billing/stripe':{createStripeClient:()=>({webhooks:{constructEvent:()=>eventInput}}),upsertBillingCustomer:()=>{legacyWrites++;},upsertSubscription:()=>{legacyWrites++;},upsertUsageLimits:()=>{legacyWrites++;}},'@/lib/env':{getStripeWebhookSecretEnv:()=> 'synthetic_webhook_fixture',isEnvConfigurationError:()=>false},'@/lib/operational-monitoring':{captureOperationalIssue:()=>{}},'@/lib/security':{checkRequestRateLimit:()=>null},'@/lib/supabase/service-role':{createServiceRoleClient:()=>{throw Error('UNEXPECTED_LEGACY_ACCESS');}},'@/lib/webhooks/event-ledger':{reserveWebhookEvent:async()=>intake,completeWebhookEvent:async(provider,id,status)=>finished.push(status),retainRejectedWebhookEvent:async()=>{}},'@/lib/commercial/stripe-server':{handleCommercialStripeEvent:async()=>handled}});
const webhookRequest=()=>new Request('https://acceptance.example/api/stripe/webhook',{method:'POST',headers:{'stripe-signature':'synthetic_fixture'},body:'synthetic_signed_event_boundary_double'});
test('new commercial events never fall through to legacy entitlements when disabled or unresolved',async()=>{
 assert.equal((await webhook.POST(webhookRequest())).status,400);assert.equal(legacyWrites,0);assert.equal(finished.at(-1),'failed');
 handled={handled:true};assert.equal((await webhook.POST(webhookRequest())).status,200);assert.equal(legacyWrites,0);
 intake={reserved:false,status:'processing',duplicateOf:'fixture'};assert.equal((await webhook.POST(webhookRequest())).status,200);assert.equal(legacyWrites,0);
 intake={reserved:false,status:'payload_mismatch',duplicateOf:'fixture'};assert.equal((await webhook.POST(webhookRequest())).status,400);
 eventInput={...eventInput,livemode:true};assert.equal((await webhook.POST(webhookRequest())).status,400);assert.equal(legacyWrites,0);
});

let adminAllowed=false,founderReads=0;
const pages=load('lib/commercial/pages.tsx',{'react/jsx-runtime':{jsx:(component,props)=>({component,props})},'next/navigation':{redirect:path=>{throw Error('REDIRECT:'+path);},notFound:()=>{throw Error('NOT_FOUND');}},'@/components/commercial/dashboard':{CommercialDashboard:()=>{}},'@/lib/supabase/server':{createClient:async()=>client},'@/lib/auth/isAdmin':{requireAdminPageAccess:async()=>{if(!adminAllowed)throw Error('ADMIN_COOKIE_REQUIRED');}},'./server':{founderCommercialSummary:async()=>{founderReads++;return {fixture:true};},requireCommercialTenant:server.requireCommercialTenant,customerCommercialSummary:server.customerCommercialSummary}});
test('founder service summary is unreachable before the existing admin page gate',async()=>{
 await assert.rejects(pages.founderCommercialPage(),/ADMIN_COOKIE_REQUIRED/);assert.equal(founderReads,0);
 adminAllowed=true;const result=await pages.founderCommercialPage(Promise.resolve({lang:'es'}));assert.equal(result.props.locale,'es');assert.equal(result.props.founder,true);assert.equal(founderReads,1);
 user=null;await assert.rejects(pages.customerCommercialPage(),/REDIRECT:.*login/);user={id:'owner'};
});

let attemptMatches=true;const query={select(){return this;},eq(){return this;},in(field,states){assert.equal(field,'state');assert.deepEqual(states,['READY','CONVERTED']);return this;},maybeSingle:async()=>({data:attemptMatches?{id:'attempt_fixture'}:null,error:null})};
const commercialHandler=load('lib/commercial/stripe-server.ts',{'server-only':{},'../billing/stripe':{createStripeClient:()=>stripe},'../supabase/service-role':{createServiceRoleClient:()=>({from:table=>table==='commercial_stripe_customers'?{...query,maybeSingle:async()=>({data:{account_id:'acct_fixture',tenant_id:'tenant_fixture'},error:null})}:query})},'./catalog':catalogModule,'./stripe-projection':projectionModule});
test('checkout signed-event correlation accepts persisted ready or converted sessions and rejects absent bindings',async()=>{
 process.env.COMMERCIAL_TEST_ENABLED='YES';
 const checkoutEvent=event('checkout.session.completed',{id:'cs_fixture',customer:'cus_fixture',metadata:{commercial_checkout_attempt:'attempt_fixture'}});
 assert.equal((await commercialHandler.handleCommercialStripeEvent(checkoutEvent,stripe)).handled,true);
 attemptMatches=false;await assert.rejects(commercialHandler.handleCommercialStripeEvent(checkoutEvent,stripe),/CHECKOUT_EVENT_BINDING/);
 delete process.env.COMMERCIAL_TEST_ENABLED;assert.equal((await commercialHandler.handleCommercialStripeEvent(checkoutEvent,stripe)).handled,false);
});
