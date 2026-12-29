import { createHash } from "node:crypto";
import { CommercialError } from "./catalog.ts";
type Row=Record<string,unknown>;
export type StripeProjection=Row&{environment:"test";currency:"eur";accountId:string;customerId:string;eventId:string;eventType:string;payloadDigest:string;occurredAt:string};
function row(v:unknown):Row{if(!v||typeof v!=="object"||Array.isArray(v))throw new CommercialError("COMMERCIAL_STRIPE_SHAPE_INVALID");return v as Row;}
function id(v:unknown){const s=typeof v==="string"?v:row(v).id;if(typeof s!=="string"||!/^[a-zA-Z0-9_]{1,240}$/.test(s))throw new CommercialError("COMMERCIAL_STRIPE_ID_INVALID");return s;}
function cents(v:unknown){if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw new CommercialError("COMMERCIAL_STRIPE_AMOUNT_INVALID");return (BigInt(v)*BigInt(10000)).toString();}
function stable(v:unknown,depth=0):string{
 if(depth>24)throw new CommercialError("COMMERCIAL_STRIPE_SHAPE_INVALID");
 if(v===null||typeof v!=="object")return JSON.stringify(v)??"null";
 if(Array.isArray(v))return '['+v.map(x=>stable(x,depth+1)).join(',')+']';
 return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable((v as Row)[k],depth+1)).join(',')+'}';
}
/** Input must already have passed the existing Stripe raw-body signature verifier.
 * This normalizer independently rejects live mode, unsupported currencies and
 * ambiguous refund bindings; it never creates a provider price, charge or key.
 */
export function projectStripeTestEvent(input:unknown,configuredAccountId:string,verifiedInvoiceBinding?:{customerId:string;invoiceId:string}):StripeProjection|null {
 const e=row(input);
 if(e.livemode!==false)throw new CommercialError("LIVE_COMMERCIAL_BILLING_NOT_AUTHORIZED",403);
 if(typeof e.type!=="string")throw new CommercialError("COMMERCIAL_STRIPE_EVENT_INVALID");
 if(!["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted","invoice.created","invoice.updated","invoice.finalized","invoice.paid","invoice.payment_succeeded","invoice.payment_failed","invoice.voided","invoice.marked_uncollectible","credit_note.created","credit_note.voided","refund.created","refund.updated"].includes(e.type))return null;
 const data=row(e.data),o=row(data.object);
 const account=id(configuredAccountId);
 if(e.account!==undefined&&id(e.account)!==account)throw new CommercialError("COMMERCIAL_STRIPE_ACCOUNT_MISMATCH",403);
 if(typeof e.created!=="number"||!Number.isSafeInteger(e.created)||e.created<0||typeof e.type!=="string")throw new CommercialError("COMMERCIAL_STRIPE_EVENT_INVALID");
 const base:StripeProjection={environment:"test",currency:"eur",accountId:account,customerId:id(o.customer??verifiedInvoiceBinding?.customerId),eventId:id(e.id),eventType:e.type,
   payloadDigest:createHash("sha256").update(stable(e)).digest("hex"),occurredAt:new Date(e.created*1000).toISOString()};
 if(["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted"].includes(e.type)){
  const items=row(o.items).data;if(!Array.isArray(items)||!items.length||items.length>32)throw new CommercialError("COMMERCIAL_STRIPE_ITEMS_INVALID");
  const fixed:{priceId:string;interval:string;amount:bigint}[]=[];const meteredPriceIds:string[]=[];
  for(const value of items){
   const item=row(value),price=row(item.price),recurring=row(price.recurring);
   if(price.livemode!==false||price.currency!=="eur"||!["month","year"].includes(String(recurring.interval))||recurring.interval_count!==1)throw new CommercialError("COMMERCIAL_STRIPE_BASE_PRICE_RECONCILIATION_REQUIRED");
   if(recurring.usage_type==="metered"){meteredPriceIds.push(id(price.id));continue;}
   const quantity=item.quantity??1;if(typeof quantity!=="number"||!Number.isSafeInteger(quantity)||quantity<1||quantity>10000)throw new CommercialError("COMMERCIAL_STRIPE_QUANTITY_INVALID");
   fixed.push({priceId:id(price.id),interval:String(recurring.interval),amount:BigInt(cents(price.unit_amount))*BigInt(quantity)});
  }
  const sameInterval=fixed.length>0&&fixed.every(v=>v.interval===fixed[0].interval);
  const interval=sameInterval?fixed[0].interval:"month";
  const amount=fixed.reduce((sum,v)=>sum+(sameInterval?v.amount:v.interval==="year"?v.amount/BigInt(12):v.amount),BigInt(0));
  const metadata=o.metadata&&typeof o.metadata==="object"?o.metadata as Row:{};
  return {...base,kind:"subscription",objectId:id(o.id),priceId:fixed.length===1?fixed[0].priceId:null,interval,amountMicroEur:amount.toString(),meteredPriceIds,checkoutAttemptId:typeof metadata.commercial_checkout_attempt==="string"?metadata.commercial_checkout_attempt:null,
   fixedRecurringOnly:true,status:String(o.status),cancelAtPeriodEnd:o.cancel_at_period_end===true};
 }
 if(["invoice.created","invoice.updated","invoice.finalized","invoice.paid","invoice.payment_succeeded","invoice.payment_failed","invoice.voided","invoice.marked_uncollectible"].includes(e.type)){
  if(o.currency!=="eur")throw new CommercialError("COMMERCIAL_STRIPE_CURRENCY_UNSUPPORTED");
  return {...base,kind:"invoice",objectId:id(o.id),status:String(o.status),paidMicroEur:cents(o.amount_paid),totalMicroEur:cents(o.total)};
 }
 if(e.type==="credit_note.created"||e.type==="credit_note.voided"||e.type==="refund.created"||e.type==="refund.updated"){
  if(o.currency!=="eur")throw new CommercialError("COMMERCIAL_STRIPE_CURRENCY_UNSUPPORTED");
  if(e.type.startsWith("refund.")&&o.status!=="succeeded")return null;
  // Refunds without an independently resolved invoice cannot affect accounting.
  const invoice=o.invoice??verifiedInvoiceBinding?.invoiceId;
  if(!invoice)throw new CommercialError("COMMERCIAL_REFUND_INVOICE_BINDING_REQUIRED",409);
  const refunds=Array.isArray(o.refunds)?o.refunds:(o.refunds as {data?:unknown[]}|undefined)?.data;
  if(e.type==="credit_note.voided"){
   if(refunds?.length)throw new CommercialError("COMMERCIAL_LINKED_REFUND_RECONCILIATION_REQUIRED",409);
   return {...base,kind:"void_credit",objectId:id(o.id),invoiceId:id(invoice)};
  }
  if(refunds?.length){
   const linked=refunds.length===1?row(refunds[0]):null;
   if(!linked||linked.amount_refunded!==o.amount||!linked.refund)throw new CommercialError("COMMERCIAL_LINKED_REFUND_RECONCILIATION_REQUIRED",409);
   return {...base,kind:"credit",objectId:id(linked.refund),invoiceId:id(invoice),adjustmentKind:"refund",amountMicroEur:cents(o.amount)};
  }
  return {...base,kind:"credit",objectId:id(o.id),invoiceId:id(invoice),adjustmentKind:e.type.startsWith("refund.")?"refund":"credit_note",amountMicroEur:cents(o.amount)};
 }
 return null;
}
