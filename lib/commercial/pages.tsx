import {redirect,notFound} from "next/navigation";
import {CommercialDashboard} from "@/components/commercial/dashboard";
import {createClient} from "@/lib/supabase/server";
import {requireAdminPageAccess} from "@/lib/auth/isAdmin";
import {customerCommercialSummary,founderCommercialSummary,requireCommercialTenant} from "./server";

export async function customerCommercialPage(params?:Promise<{lang?:string}>){
 const locale=(await params)?.lang==="es"?"es":"en";
 let context:Awaited<ReturnType<typeof requireCommercialTenant>>;
 try{context=await requireCommercialTenant();}catch(e){const error=e as {status?:number};if(error.status===401)redirect("/login?next=/billing/commercial");if(error.status===403)notFound();throw e;}
 const summary=await customerCommercialSummary(context.client,context.tenantId);
 return <CommercialDashboard summary={summary} locale={locale}/>;
}
export async function founderCommercialPage(params?:Promise<{lang?:string}>){
 const locale=(await params)?.lang==="es"?"es":"en";
 const client=await createClient();await requireAdminPageAccess(client,{path:"/back-office/commercial"});
 return <CommercialDashboard summary={await founderCommercialSummary()} locale={locale} founder/>;
}
