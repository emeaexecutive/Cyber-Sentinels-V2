import { Client } from "pg";
import { SUPABASE_DATABASE_ROOT_CA } from "./supabase-root-ca.ts";

type Environment = Record<string, string | undefined>;
type Json = Record<string, unknown>;
export type ScopedCommand = { relation?: string; rpc?: string; args?: Json; action?: string; columns?: string; rows?: Json[]; filters?: Json[]; order?: Json[]; limit?: number; single?: string; returning?: boolean; count?: boolean; head?: boolean; conflict?: string };
export type ScopedResult = { data: any; error: { code: string; message: string } | null; count?: number | null };
export type ScopedTransport = (command: ScopedCommand) => Promise<ScopedResult>;
export function scopedDatabaseFailureMetadata(error: unknown) {
  const failure = error && typeof error === "object" ? error as { code?: unknown; message?: unknown } : {};
  const nodeCodes = ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN", "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID"];
  const code = typeof failure.code === "string" && (/^[0-9A-Z]{5}$/.test(failure.code) || nodeCodes.includes(failure.code)) ? failure.code : "SCOPED_DATABASE_UNAVAILABLE";
  const denials = ["SCOPED_BINDING_DENIED", "SCOPED_CURRENT_OWNER_APPROVAL_REQUIRED", "SCOPED_CURRENT_OWNER_MEMBERSHIP_REQUIRED", "SCOPED_PRIVILEGE_DENIED", "SCOPED_FUNCTION_DEPENDENCY_DRIFT", "SCOPED_RELATION_DEPENDENCY_DRIFT", "SCOPED_POLICY_DEPENDENCY_DRIFT", "SCOPED_EFFECTIVE_PRIVILEGE_DRIFT", "SCOPED_RPC_DENIED", "SCOPED_RPC_ARGUMENTS_DENIED", "SCOPED_RPC_SHAPE_DENIED", "SCOPED_DATABASE_RESULT_INVALID"];
  const reason = typeof failure.message === "string" && denials.includes(failure.message) ? failure.message : "UNAVAILABLE";
  return { code, reason };
}
const identifier = /^[a-z][a-z0-9_]{0,79}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const staging = "agpyhygpfmppjkxwcpac";
export function scopedApplicationBinding(env: Environment) {
  if (env.QUALIFICATION_SCOPED_APPLICATION !== "true") {
    if (env.VERCEL_ENV === "preview" && env.VERCEL_PROJECT_ID === "prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk") throw new Error("SCOPED_APPLICATION_REQUIRED");
    return null;
  }
  if (env.VERCEL_ENV !== "preview" || env.VERCEL_PROJECT_ID !== "prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk"
    || env.CYBER_SENTINELS_ENVIRONMENT !== "staging" || env.CONTROL_PLANE_STAGING_QUALIFICATION !== "true"
    || env.CYBER_SENTINELS_PUBLIC_ORIGIN !== "https://cyber-sentinels-pr58-acceptance.vercel.app"
    || env.NEXT_PUBLIC_SUPABASE_URL !== `https://${staging}.supabase.co`
    || env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || env.SUPABASE_ACCESS_TOKEN
    || !uuid.test(env.QUALIFICATION_TENANT_ID ?? "") || !uuid.test(env.QUALIFICATION_OWNER_ID ?? "")
    || !/^qualification:[A-Za-z0-9_.:-]{8,120}$/.test(env.QUALIFICATION_RUN_ID ?? "")) throw new Error("SCOPED_APPLICATION_BINDING_DENIED");
  const url = new URL(env.QUALIFICATION_APPLICATION_DATABASE_URL ?? "");
  const username = decodeURIComponent(url.username);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.password || url.hash || url.search || url.pathname !== "/postgres"
    || !["", "5432", "6543"].includes(url.port)
    || !(url.hostname === `db.${staging}.supabase.co` && username === "qualification31_login"
      || url.hostname.endsWith(".pooler.supabase.com") && username === `qualification31_login.${staging}`)) throw new Error("SCOPED_APPLICATION_DATABASE_DENIED");
  return { url: url.href, tenant: env.QUALIFICATION_TENANT_ID!, owner: env.QUALIFICATION_OWNER_ID!, run: env.QUALIFICATION_RUN_ID! };
}

function checkedIdentifier(value: string) { if (!identifier.test(value)) throw new Error("SCOPED_IDENTIFIER_DENIED"); return value; }
function checkedColumns(value: string) {
  if (value !== "*" && (!value || value.split(",").some(column => !identifier.test(column)))) throw new Error("SCOPED_COLUMNS_DENIED");
  return value;
}
/** Subset of PostgREST actually used by the public API. No raw SQL, joins, Auth-admin,
 * schema switching or implicit privileged fallback. Database wrapper is a separate boundary. */
class ScopedQuery implements PromiseLike<ScopedResult> {
  private command: ScopedCommand;
  private pending?: Promise<ScopedResult>;
  private readonly transport: ScopedTransport;
  constructor(relation: string, transport: ScopedTransport) { this.transport = transport; this.command = { relation: checkedIdentifier(relation), action: "select", columns: "*", filters: [], order: [], limit: 501 }; }
  private mutable() { if (this.pending) throw new Error("SCOPED_QUERY_ALREADY_EXECUTED"); }
  select(columns = "*", options: { count?: string; head?: boolean } = {}) { this.mutable(); this.command.columns = checkedColumns(columns); this.command.returning = true; this.command.count = options.count === "exact"; this.command.head = options.head === true; return this; }
  insert(value: Json | Json[]) { return this.write("insert", value); }
  update(value: Json) { return this.write("update", value); }
  upsert(value: Json | Json[], options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    if (options.ignoreDuplicates !== true || options.onConflict !== "enterprise_id,node_type,external_id") throw new Error("SCOPED_UPSERT_DENIED");
    this.write("insert", value); this.command.conflict = options.onConflict; return this;
  }
  private write(action: string, value: Json | Json[]) { this.mutable(); const rows = Array.isArray(value) ? value : [value]; if (!rows.length || rows.length > 100 || rows.some(row => !row || Array.isArray(row) || typeof row !== "object" || !Object.keys(row).length || Object.keys(row).some(key => !identifier.test(key)))) throw new Error("SCOPED_ROWS_DENIED"); this.command.action = action; this.command.rows = rows; this.command.returning = false; return this; }
  private filter(op: string, column: string, value: unknown) { this.mutable(); this.command.filters!.push({ op, column: checkedIdentifier(column), value }); if (this.command.filters!.length > 32) throw new Error("SCOPED_FILTER_LIMIT"); return this; }
  eq(column: string, value: unknown) { return this.filter("eq", column, value); }
  gt(column: string, value: unknown) { return this.filter("gt", column, value); }
  not(column: string, operator: string, value: unknown) { if (operator !== "is" || value !== null) throw new Error("SCOPED_NOT_DENIED"); return this.filter("not_is", column, null); }
  is(column: string, value: null | boolean) { return this.filter("is", column, value); }
  ilike(column: string, value: string) { return this.filter("ilike", column, value); }
  in(column: string, value: unknown[]) { if (!Array.isArray(value) || value.length > 501) throw new Error("SCOPED_IN_DENIED"); return this.filter("in", column, value); }
  or(value: string) {
    // The consent repository's fixed keyset cursor is the only supported nested
    // PostgREST expression. Serialize typed values, never a SQL fragment.
    if (this.command.relation === "consent_receipts") {
      const cursor = /^occurred_at\.lt\.([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z),and\(occurred_at\.eq\.\1,receipt_id\.lt\.([0-9a-f-]{36})\)$/.exec(value);
      if (!cursor || !uuid.test(cursor[2]) || new Date(cursor[1]).toISOString() !== cursor[1]) throw new Error("SCOPED_CONSENT_CURSOR_DENIED");
      this.mutable(); this.command.filters!.push({ op: "consent_cursor", occurredAt: cursor[1], receiptId: cursor[2] }); return this;
    }
    const terms = value.split(",");
    if (terms.length !== 2) throw new Error("SCOPED_OR_DENIED");
    const parsed = terms.map(term => { const match = /^([a-z][a-z0-9_]{0,79})\.(eq|is)\.(null|[a-zA-Z0-9_:-]{1,240})$/.exec(term); if (!match) throw new Error("SCOPED_OR_DENIED"); return { column: match[1], op: match[2], value: match[3] === "null" ? null : match[3] }; });
    this.mutable(); this.command.filters!.push({ op: "or", terms: parsed }); return this;
  }
  order(column: string, options: { ascending?: boolean } = {}) { this.mutable(); this.command.order!.push({ column: checkedIdentifier(column), ascending: options.ascending !== false }); if (this.command.order!.length > 8) throw new Error("SCOPED_ORDER_DENIED"); return this; }
  limit(limit: number) { this.mutable(); if (!Number.isInteger(limit) || limit < 1 || limit > 501) throw new Error("SCOPED_LIMIT_DENIED"); this.command.limit = limit; return this; }
  single() { this.mutable(); this.command.single = "required"; return this; }
  // PostgREST returns<T>() is a type assertion, never a new database command.
  returns<T>() { return this as unknown as PromiseLike<Omit<ScopedResult, "data"> & { data: T }>; }
  maybeSingle() { this.mutable(); this.command.single = "optional"; return this; }
  then<TResult1 = ScopedResult, TResult2 = never>(onfulfilled?: ((value: ScopedResult) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null): Promise<TResult1 | TResult2> {
    this.pending ??= this.transport(structuredClone(this.command)); return this.pending.then(onfulfilled, onrejected);
  }
}
export function createScopedApplicationPort(transport: ScopedTransport) {
  return Object.freeze({
    from: (relation: string) => new ScopedQuery(relation, transport),
    rpc: (name: string, args: Json = {}) => { checkedIdentifier(name); if (!args || Array.isArray(args) || Object.keys(args).some(key => !identifier.test(key))) throw new Error("SCOPED_RPC_ARGS_DENIED"); return transport({ rpc: name, args }); },
  });
}
export function createScopedApplicationClient(env: Environment = process.env) {
  const binding = scopedApplicationBinding(env);
  if (!binding) throw new Error("SCOPED_APPLICATION_DISABLED");
  return createScopedApplicationPort(async command => {
    if (Buffer.byteLength(JSON.stringify(command), "utf8") > 262144) return { data: null, error: { code: "54000", message: "Scoped operation exceeds limit." } };
    const client = new Client({ connectionString: binding.url, ssl: { rejectUnauthorized: true, ca: SUPABASE_DATABASE_ROOT_CA }, connectionTimeoutMillis: 5000, statement_timeout: 5000, query_timeout: 7000 });
    try {
      await client.connect();
      const result = await client.query("select qualification31.execute($1::uuid,$2::uuid,$3::text,$4::jsonb) as result", [binding.tenant, binding.owner, binding.run, JSON.stringify(command)]);
      if (result.rows.length !== 1 || !result.rows[0].result || typeof result.rows[0].result !== "object") throw new Error("SCOPED_DATABASE_RESULT_INVALID");
      return result.rows[0].result as ScopedResult;
    } catch (error) {
      const code = String((error as { code?: string }).code ?? "SCOPED_DATABASE_UNAVAILABLE");
      console.error("Scoped database operation failed.", { operation: command.rpc ?? command.relation, ...scopedDatabaseFailureMetadata(error) });
      return { data: null, error: { code: /^[A-Z0-9_]{5,50}$/.test(code) ? code : "SCOPED_DATABASE_UNAVAILABLE", message: "Scoped application database operation denied or unavailable." } };
    } finally { await client.end(); }
  });
}
