import "server-only";
import {Client} from "pg";
import {requireAdminPageAccess} from "@/lib/auth/isAdmin";
import {createClient} from "@/lib/supabase/server";
import {scopedApplicationBinding} from "./scoped-application-client";
import {SUPABASE_DATABASE_ROOT_CA} from "./supabase-root-ca";

/** Separate bounded admin port: verified session + allowlist + admin cookie,
 * then database-pinned actor/target/expiry. Never uses the customer execution port. */
export async function stagingAdminApproval<T = unknown>(operation: "read" | "transition", input?: {userId:string;status:string;reason:string}) {
 const binding=scopedApplicationBinding(process.env);
 if(!binding) throw new Error("STAGING_ADMIN_PORT_DISABLED");
 const admin=await requireAdminPageAccess(await createClient(),{path:"/admin/access-approvals",action:operation});
 const client=new Client({connectionString:binding.url,ssl:{rejectUnauthorized:true,ca:SUPABASE_DATABASE_ROOT_CA},connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:7000});
 try {
  await client.connect();
  const result=await client.query("select qualification31.admin_approval($1::uuid,$2::text,$3::uuid,$4::text,$5::text) as result",[admin.id,operation,input?.userId??null,input?.status??null,input?.reason??null]);
  return result.rows[0].result as {data:T|null;events?:unknown[];error:{code:string;message:string}|null};
 } catch {
  return {data:null,events:[],error:{code:"STAGING_ADMIN_UNAVAILABLE",message:"Scoped administrator operation unavailable."}};
 } finally {await client.end();}
}
