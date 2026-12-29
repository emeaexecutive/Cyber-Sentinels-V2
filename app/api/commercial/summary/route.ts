import {NextResponse} from "next/server";
import {requireCommercialTenant,customerCommercialSummary} from "@/lib/commercial/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 try{const c=await requireCommercialTenant(request),summary=await customerCommercialSummary(c.client,c.tenantId);return NextResponse.json(summary,{status:summary.availability==="AVAILABLE"?200:503,headers:{"cache-control":"no-store"}});}
 catch(e){const error=e as {status?:number;code?:string};return NextResponse.json({error:error.code??"COMMERCIAL_ACCESS_UNAVAILABLE"},{status:error.status??503,headers:{"cache-control":"no-store"}});}
}
