import "server-only";
import type Stripe from "stripe";
import { createStripeClient } from "../billing/stripe";
import { createServiceRoleClient } from "../supabase/service-role";
import { CommercialError, type Meter } from "./catalog";
import type { TestMeterProvider } from "./postgres";
import { projectStripeTestEvent } from "./stripe-projection";

/** Feature remains off until the existing test-only account/bindings are qualified. */
export async function handleCommercialStripeEvent(event:Stripe.Event,stripe:Stripe) {
  if(process.env.COMMERCIAL_TEST_ENABLED!=="YES")return {handled:false};
  if(event.livemode!==false)throw new CommercialError("LIVE_COMMERCIAL_BILLING_NOT_AUTHORIZED",403);
  const o=event.data.object as unknown as {customer?:string|{id:string};charge?:string|{id:string};status?:string;id?:string;metadata?:Record<string,string>};
  let customer=typeof o.customer==="string"?o.customer:o.customer?.id;
  let invoiceBinding:{customerId:string;invoiceId:string}|undefined;
  if(event.type.startsWith("refund.")){
    if(o.status!=="succeeded")return {handled:false};
    const chargeId=typeof o.charge==="string"?o.charge:o.charge?.id;
    if(!chargeId)throw new CommercialError("COMMERCIAL_REFUND_CHARGE_BINDING_REQUIRED",409);
    const charge=await stripe.charges.retrieve(chargeId);
    if(charge.livemode!==false)throw new CommercialError("LIVE_COMMERCIAL_BILLING_NOT_AUTHORIZED",403);
    customer=typeof charge.customer==="string"?charge.customer:charge.customer?.id;
    const intent=typeof charge.payment_intent==="string"?charge.payment_intent:charge.payment_intent?.id;
    if(!customer||!intent)throw new CommercialError("COMMERCIAL_REFUND_INVOICE_BINDING_REQUIRED",409);
    const payments=await stripe.invoicePayments.list({payment:{type:"payment_intent",payment_intent:intent},status:"paid",limit:2});
    if(payments.has_more||payments.data.length!==1)throw new CommercialError("COMMERCIAL_REFUND_INVOICE_BINDING_REQUIRED",409);
    const invoiceId=typeof payments.data[0].invoice==="string"?payments.data[0].invoice:payments.data[0].invoice.id;
    const invoice=await stripe.invoices.retrieve(invoiceId),invoiceCustomer=typeof invoice.customer==="string"?invoice.customer:invoice.customer?.id;
    if(invoice.livemode!==false||invoiceCustomer!==customer)throw new CommercialError("COMMERCIAL_REFUND_INVOICE_BINDING_REQUIRED",409);
    invoiceBinding={customerId:customer,invoiceId};
  }
  if(!customer)return {handled:false};
  const db=createServiceRoleClient();
  const binding=await db.from("commercial_stripe_customers").select("account_id,tenant_id").eq("customer_id",customer).eq("environment","test").maybeSingle();
  if(binding.error)throw new CommercialError("COMMERCIAL_TEST_SCHEMA_UNAVAILABLE",503);
  if(!binding.data)return {handled:false};
  const account=await stripe.accounts.retrieveCurrent();
  if(account.id!==binding.data.account_id)throw new CommercialError("COMMERCIAL_STRIPE_ACCOUNT_MISMATCH",403);
  if(event.type==="checkout.session.completed"&&o.metadata?.commercial_checkout_attempt){
    const attempt=await db.from("commercial_checkout_attempts").select("id").eq("id",o.metadata.commercial_checkout_attempt).eq("tenant_id",binding.data.tenant_id).eq("provider_session_id",o.id).in("state",["READY","CONVERTED"]).maybeSingle();
    if(attempt.error||!attempt.data)throw new CommercialError("COMMERCIAL_CHECKOUT_EVENT_BINDING_REQUIRED",409);
    // Subscription events perform the transactional entitlement projection.
    return {handled:true,status:"CORRELATED_AWAITING_SUBSCRIPTION_PROJECTION"};
  }
  const projection=projectStripeTestEvent(event,account.id,invoiceBinding);
  if(!projection)return {handled:false};
  const result=await db.rpc("apply_commercial_stripe_event_v1",{p:projection});
  if(result.error||!result.data)throw new CommercialError("COMMERCIAL_STRIPE_RECONCILIATION_REQUIRED",503);
  return result.data as {handled:boolean;duplicate?:boolean;status?:string};
}

/** Uses the original test-key-only Stripe client. No price/key/product creation. */
export function createTestMeterProvider(bindings:Partial<Record<Meter,{eventName:string;priceId:string}>>):TestMeterProvider {
  if(process.env.COMMERCIAL_TEST_ENABLED!=="YES")throw new CommercialError("COMMERCIAL_TEST_NOT_ENABLED",503);
  const stripe=createStripeClient();
  return {environment:"test",async send(input){
    const binding=bindings[input.meter as Meter],name=binding?.eventName;
    if(!binding||!name||!/^[A-Za-z0-9_]{1,100}$/.test(name))throw new CommercialError("APPROVED_TEST_METER_BINDING_REQUIRED",503);
    const now=Math.floor(Date.now()/1000);if(input.timestamp<now-35*86400||input.timestamp>now+300)throw new CommercialError("COMMERCIAL_METER_PERIOD_RECONCILIATION_REQUIRED",409);
    const account=await stripe.accounts.retrieveCurrent();if(account.id!==input.accountId)throw new CommercialError("COMMERCIAL_STRIPE_ACCOUNT_MISMATCH",403);
    const price=await stripe.prices.retrieve(binding.priceId),decimal=String(price.unit_amount_decimal??price.unit_amount);
    const parts=/^(\d+)(?:\.(\d{1,4}))?$/.exec(decimal);
    if(!parts||price.livemode!==false||price.currency!=="eur"||!price.active||price.recurring?.usage_type!=="metered"||
      (BigInt(parts[1])*BigInt(10000)+BigInt((parts[2]??"").padEnd(4,"0"))).toString()!==input.unitMicroEur)throw new CommercialError("COMMERCIAL_TEST_PRICE_RATE_MISMATCH",409);
    const meterId=price.recurring.meter;if(!meterId)throw new CommercialError("APPROVED_TEST_METER_BINDING_REQUIRED",503);
    const meter=await stripe.billing.meters.retrieve(meterId);
    if(meter.event_name!==name||meter.status!=="active"||meter.default_aggregation.formula!=="sum"||meter.customer_mapping.event_payload_key!=="stripe_customer_id"||meter.value_settings.event_payload_key!=="value")throw new CommercialError("COMMERCIAL_TEST_METER_MISMATCH",409);
    const event=await stripe.billing.meterEvents.create({event_name:name,identifier:input.identifier,payload:{stripe_customer_id:input.customerId,value:String(input.quantity)},timestamp:input.timestamp},
      {idempotencyKey:input.identifier});
    if(event.livemode!==false||event.identifier!==input.identifier||event.event_name!==name)throw new CommercialError("COMMERCIAL_PROVIDER_ACK_NOT_AUTHENTICATED",502);
    return {id:event.identifier};
  }};
}
