import "server-only";
import { createStripeClient } from "../billing/stripe";
import { createServiceRoleClient } from "../supabase/service-role";
import { CommercialError,plan } from "./catalog";

function testOnly(){
  if(process.env.COMMERCIAL_TEST_ENABLED!=="YES")throw new CommercialError("PROPOSED_PACKAGES_NOT_ACTIVATED",503);
  if(process.env.VERCEL_ENV==="production"||process.env.CYBER_SENTINELS_ENVIRONMENT?.toUpperCase()==="PRODUCTION")throw new CommercialError("PRODUCTION_BILLING_CHANGES_NOT_AUTHORIZED",403);
}
type Reservation={id:string;duplicate:boolean;state:string;url?:string;sessionId?:string;customerId?:string;accountId?:string;priceId?:string;amountMicroEur?:string;interval?:"month"|"year"};
export async function commercialTestCheckout(tenantId:string,userId:string,body:Record<string,unknown>,origin:string){
  testOnly();
  if(Object.keys(body).some(k=>!["plan","interval","requestId"].includes(k))||typeof body.plan!=="string"||!["month","year"].includes(String(body.interval))||typeof body.requestId!=="string"||!/^[A-Za-z0-9_:/.-]{1,120}$/.test(body.requestId))throw new CommercialError("COMMERCIAL_CHECKOUT_INPUT_INVALID",400);
  plan(body.plan);const db=createServiceRoleClient();
  const reserved=await db.rpc("reserve_commercial_checkout_v1",{p_tenant:tenantId,p_request:body.requestId,p_plan:body.plan,p_interval:body.interval});
  if(reserved.error||!reserved.data)throw new CommercialError("APPROVED_EXISTING_TEST_CUSTOMER_PRICE_AND_CONTRACT_REQUIRED",409);
  const r=reserved.data as Reservation;
  if(r.duplicate){
    if(r.state==="READY"&&r.url)return {url:r.url,duplicate:true,environment:"test"};
    throw new CommercialError("CHECKOUT_PENDING_PROVIDER_RECONCILIATION_NO_NEW_SESSION",409);
  }
  try{
    const stripe=createStripeClient(),account=await stripe.accounts.retrieveCurrent();
    if(account.id!==r.accountId||!r.priceId||!r.customerId)throw new CommercialError("COMMERCIAL_STRIPE_ACCOUNT_MISMATCH",403);
    const [price,customer]=await Promise.all([stripe.prices.retrieve(r.priceId),stripe.customers.retrieve(r.customerId)]);
    if(customer.deleted||customer.livemode!==false||price.livemode!==false||!price.active||price.currency!=="eur"||!price.recurring||price.recurring.interval!==r.interval||price.recurring.interval_count!==1||
      price.unit_amount===null||(BigInt(price.unit_amount)*BigInt(10000)).toString()!==r.amountMicroEur)throw new CommercialError("APPROVED_TEST_PRICE_OR_CUSTOMER_MISMATCH",409);
    const metadata={commercial_plan:plan(body.plan).id,commercial_checkout_attempt:r.id,tenant_id:tenantId,user_id:userId};
    const session=await stripe.checkout.sessions.create({mode:"subscription",customer:r.customerId,line_items:[{price:r.priceId,quantity:1}],
      success_url:origin+"/billing/commercial?checkout=success",cancel_url:origin+"/billing/commercial?checkout=canceled",metadata,subscription_data:{metadata}},
      {idempotencyKey:"cs-checkout-"+r.id});
    if(!session.url||session.livemode!==false||new URL(session.url).protocol!=="https:"||new URL(session.url).hostname!=="checkout.stripe.com")throw new CommercialError("COMMERCIAL_TEST_SESSION_NOT_VERIFIED",502);
    const update=await db.from("commercial_checkout_attempts").update({state:"READY",provider_session_id:session.id,provider_url:session.url,updated_at:new Date().toISOString()}).eq("id",r.id).eq("tenant_id",tenantId).eq("state","RESERVED");
    if(update.error)throw new CommercialError("COMMERCIAL_CHECKOUT_ACK_PERSISTENCE_UNCERTAIN",503);
    return {url:session.url,duplicate:false,environment:"test"};
  }catch(error){
    await db.from("commercial_checkout_attempts").update({state:"UNKNOWN",updated_at:new Date().toISOString()}).eq("id",r.id).eq("state","RESERVED");
    throw error;
  }
}
export async function commercialTestPortal(tenantId:string,origin:string){
  testOnly();const db=createServiceRoleClient();const row=await db.from("commercial_stripe_customers").select("customer_id,account_id").eq("tenant_id",tenantId).eq("environment","test").maybeSingle();
  if(row.error||!row.data)throw new CommercialError("EXISTING_TEST_CUSTOMER_BINDING_REQUIRED",409);
  const stripe=createStripeClient(),account=await stripe.accounts.retrieveCurrent();if(account.id!==row.data.account_id)throw new CommercialError("COMMERCIAL_STRIPE_ACCOUNT_MISMATCH",403);
  const session=await stripe.billingPortal.sessions.create({customer:row.data.customer_id,return_url:origin+"/billing/commercial"});
  const url=new URL(session.url);if(url.protocol!=="https:"||url.hostname!=="billing.stripe.com")throw new CommercialError("COMMERCIAL_PORTAL_RESPONSE_INVALID",502);
  return {url:session.url,environment:"test"};
}
