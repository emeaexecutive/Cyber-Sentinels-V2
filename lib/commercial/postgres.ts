import type { UsageRecord, UsageStore } from "./usage.ts";
import { CommercialError } from "./catalog.ts";

export type SqlClient = { query: (sql:string,values?:unknown[]) => Promise<{rows:Record<string,unknown>[];rowCount?:number|null}>;release?:()=>void };
export type SqlPool = SqlClient & { connect:()=>Promise<SqlClient> };
export class PostgresUsageStore implements UsageStore {
  constructor(private readonly sql:SqlClient) {}
  async record(usage:UsageRecord) {
    const r=await this.sql.query("select public.record_commercial_usage_v1($1::jsonb) as receipt",[JSON.stringify(usage)]);
    const v=r.rows[0]?.receipt as {id:string;duplicate:boolean;chargeMicroEur:string;status:string}|undefined;
    if(!v)throw new CommercialError("COMMERCIAL_USAGE_PERSISTENCE_UNAVAILABLE",503);
    return v;
  }
}
export interface TestMeterProvider {
  readonly environment:"test";
  send(input:{identifier:string;customerId:string;accountId:string;meter:string;unitMicroEur:string;timestamp:number;quantity:1}):Promise<{id:string}>;
}
/** Durable claim before external I/O. UNKNOWN is never blindly re-sent. */
export async function dispatchTestMeter(pool:SqlPool,usageId:string,provider:TestMeterProvider) {
  if(provider.environment!=="test")throw new CommercialError("LIVE_COMMERCIAL_BILLING_NOT_AUTHORIZED",403);
  const c=await pool.connect();let row:Record<string,unknown>|undefined;
  try{
    await c.query("begin");
    const selected=await c.query(`select o.*,u.meter,u.occurred_at,u.billing_status,u.charge_micro_eur::text,b.customer_id,b.account_id
      from public.commercial_meter_outbox o join public.commercial_usage u on u.id=o.usage_id
      join public.commercial_stripe_customers b on b.tenant_id=o.tenant_id and b.environment='test'
      where o.usage_id=$1 for update of o`,[usageId]);row=selected.rows[0];
    if(!row){await c.query("rollback");return {status:"BINDING_OR_OUTBOX_NOT_CONFIGURED",sent:false};}
    if(row.state!=="PENDING"){await c.query("rollback");return {status:String(row.state),sent:false};}
    if(row.billing_status!=="ACCRUED_TEST")throw new CommercialError("APPROVED_TEST_ACCRUAL_REQUIRED",409);
    await c.query("update public.commercial_meter_outbox set state='SENDING',attempts=attempts+1,attempted_at=now(),updated_at=now() where usage_id=$1",[usageId]);
    await c.query("commit");
  }catch(e){await c.query("rollback").catch(()=>undefined);throw e;}finally{c.release?.();}
  try{
    const result=await provider.send({identifier:String(row.identifier),customerId:String(row.customer_id),accountId:String(row.account_id),meter:String(row.meter),unitMicroEur:String(row.charge_micro_eur),timestamp:Math.floor(new Date(String(row.occurred_at)).getTime()/1000),quantity:1});
    if(typeof result?.id!=="string"||!/^[A-Za-z0-9_:/.-]{1,240}$/.test(result.id))throw new CommercialError("COMMERCIAL_PROVIDER_ACK_NOT_AUTHENTICATED",502);
    await pool.query("update public.commercial_meter_outbox set state='ACKNOWLEDGED',provider_event_id=$2,updated_at=now() where usage_id=$1 and state='SENDING'",[usageId,result.id]);
    return {status:"ACKNOWLEDGED",sent:true,identifier:String(row.identifier)};
  }catch{
    await pool.query("update public.commercial_meter_outbox set state='UNKNOWN',updated_at=now() where usage_id=$1 and state='SENDING'",[usageId]).catch(()=>undefined);
    return {status:"UNKNOWN_REQUIRES_PROVIDER_RECONCILIATION",sent:true,executionRetried:false};
  }
}

/** An interrupted SENDING state cannot be treated as an unsent meter event. */
export async function reconcileInterruptedMeterClaims(sql:SqlClient) {
  const result=await sql.query("update public.commercial_meter_outbox set state='UNKNOWN',updated_at=now() where state='SENDING' and attempted_at < now()-interval '30 minutes' returning usage_id");
  return {status:"UNKNOWN_PRESERVED",count:result.rows.length,resubmitted:0};
}
