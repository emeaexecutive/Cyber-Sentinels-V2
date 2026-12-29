import "server-only";
import { createClient } from "../supabase/server";
import { createServiceRoleClient } from "../supabase/service-role";
import { resolveSessionTenant } from "../trust-transaction/server";
import { resolveIdentityEnterprise } from "../identity-signals/enterprise-context";
import { CommercialError } from "./catalog";
import {deriveCommercialEntitlements} from "./entitlements";

export type CommercialSummary = {
  availability:"AVAILABLE"|"UNAVAILABLE";environment:string;periodStart?:string;
  testRecurringMicroEur:string|null;testPaidInvoicesMicroEur:string|null;testCreditsMicroEur:string|null;testAccruedMicroEur:string|null;
  activeAgents:number|null;verifiedAgentsObserved:number|null;operations:number|null;protectedOutcomes:number|null;excluded:number|null;ambiguous:number|null;
  liveRevenue:{status:string;mrrMicroEur:null;arrMicroEur:null};
  moduleUsage:{module:string;operations:number;protected_outcomes:number;estimated_test_fees_micro_eur:string}[];
  meterUsage:{meter:string;eligible_units:number}[];
  customers:{tenant_id:string;subscriptions:number;fixed_test_mrr_micro_eur:string}[];
  subscriptionHistory:{subscription_id:string;status:string;price_id?:string|null;interval_unit:string;amount_micro_eur:string;cancel_at_period_end:boolean}[];
  invoices:{invoice_id:string;status:string;total_micro_eur:string;amount_paid_micro_eur:string;evidence_ref:string}[];
  adjustments:{adjustment_id:string;invoice_id:string;kind:string;status:string;amount_micro_eur:string;evidence_ref:string}[];
  evidence:{id:string;operation_id:string;module:string;outcome:string;eligibility:string;evidence_ref:string;evidence_digest:string;charge_micro_eur:string}[];
  contract:{plan:string;approval:string;pricingVersion:string;terms:Record<string,unknown>;environment:string}|null;
  actualCostData:string;modulePaidRevenue:string;enterprisePipeline:{status:string;intakeRequests:number|null;contractedRevenueMicroEur:null}|null;code?:string;
  commercialEntitlements?:ReturnType<typeof deriveCommercialEntitlements>;
};
export function unavailableSummary(code="COMMERCIAL_DATA_NOT_CONFIGURED"):CommercialSummary {
  return {availability:"UNAVAILABLE",environment:"NO_VERIFIED_BILLING_SOURCE",code,testRecurringMicroEur:null,testPaidInvoicesMicroEur:null,testCreditsMicroEur:null,testAccruedMicroEur:null,
    activeAgents:null,verifiedAgentsObserved:null,operations:null,protectedOutcomes:null,excluded:null,ambiguous:null,
    liveRevenue:{status:"NO_AUTHENTICATED_LIVE_INVOICE_SOURCE",mrrMicroEur:null,arrMicroEur:null},moduleUsage:[],meterUsage:[],customers:[],subscriptionHistory:[],invoices:[],adjustments:[],evidence:[],contract:null,
    actualCostData:"NOT_CONNECTED",modulePaidRevenue:"UNALLOCATED_NO_APPROVED_INVOICE_LINE_BINDINGS",enterprisePipeline:null};
}
/** Reuses existing session, workspace RLS, and owner/admin membership boundaries. */
export async function requireCommercialTenant(request?:Request) {
  if(request?.headers.has("x-enterprise-id")){
    const c=await resolveIdentityEnterprise(request,["owner","admin"]);
    return {client:c.supabase,user:c.user,tenantId:c.enterpriseId};
  }
  const client=await createClient();const {data:{user},error}=await client.auth.getUser();
  if(error||!user)throw new CommercialError("AUTHENTICATION_REQUIRED",401);
  const tenant=await resolveSessionTenant(client,user);
  const workspace=await client.from("trust_workspaces").select("created_by").eq("id",tenant.id).maybeSingle();
  if(workspace.error||!workspace.data)throw new CommercialError("COMMERCIAL_TENANT_ACCESS_DENIED",403);
  if(workspace.data.created_by!==user.id){
    const membership=await client.from("workspace_members").select("role").eq("workspace_id",tenant.id).eq("user_id",user.id).maybeSingle();
    if(membership.error||!membership.data||!["owner","admin"].includes(String(membership.data.role)))throw new CommercialError("COMMERCIAL_OWNER_OR_ADMIN_REQUIRED",403);
  }
  return {client,user,tenantId:tenant.id};
}
export async function customerCommercialSummary(client:Awaited<ReturnType<typeof createClient>>,tenantId:string):Promise<CommercialSummary>{
  const result=await client.rpc("commercial_summary_v1",{p_tenant:tenantId});
  if(result.error||!result.data)return unavailableSummary();
  const summary=result.data as CommercialSummary;summary.commercialEntitlements=deriveCommercialEntitlements(summary.contract,summary.subscriptionHistory[0]);return summary;
}
/** Caller must first pass the existing verified-admin-cookie/allowlist gate. */
export async function founderCommercialSummary():Promise<CommercialSummary>{
  const db=createServiceRoleClient();
  const [result,intake]=await Promise.all([db.rpc("commercial_summary_v1",{p_tenant:null}),db.from("enterprise_access_requests").select("id",{count:"exact",head:true})]);
  const summary=result.error||!result.data?unavailableSummary():result.data as CommercialSummary;
  summary.enterprisePipeline={status:intake.error?"INTAKE_SOURCE_UNAVAILABLE":"EXISTING_ACCESS_REQUEST_INTAKE_NOT_QUALIFIED_PIPELINE",intakeRequests:intake.error?null:intake.count,contractedRevenueMicroEur:null};
  return summary;
}
export function commercialRequestOrigin(request:Request){
  const origin=new URL(request.url).origin;
  if(request.headers.get("origin")!==origin||request.headers.get("sec-fetch-site")==="cross-site")throw new CommercialError("COMMERCIAL_SAME_ORIGIN_REQUIRED",403);
  return origin;
}
export async function commercialBody(request:Request){
  if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw new CommercialError("JSON_REQUIRED",415);
  const reader=request.body?.getReader();if(!reader)throw new CommercialError("BODY_REQUIRED",400);
  const chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();throw new CommercialError("BODY_TOO_LARGE",413);}chunks.push(value);}}
  finally{reader.releaseLock();}
  try{const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(!body||typeof body!=="object"||Array.isArray(body))throw Error();return body as Record<string,unknown>;}
  catch{throw new CommercialError("INVALID_JSON",400);}
}
