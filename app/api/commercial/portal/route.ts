import {NextResponse} from "next/server";
import {checkRequestRateLimit} from "@/lib/security";
import {commercialRequestOrigin,requireCommercialTenant} from "@/lib/commercial/server";
import {commercialTestPortal} from "@/lib/commercial/checkout";
export async function POST(request:Request){
 const limited=checkRequestRateLimit({req:request,route:"/api/commercial/portal",limit:10,windowMs:60000});if(limited)return limited;
 try{const origin=commercialRequestOrigin(request),c=await requireCommercialTenant(request);return NextResponse.json(await commercialTestPortal(c.tenantId,origin),{headers:{"cache-control":"no-store"}});}
 catch(e){const error=e as {status?:number;code?:string};return NextResponse.json({error:error.code??"COMMERCIAL_PORTAL_UNAVAILABLE"},{status:error.status??503,headers:{"cache-control":"no-store"}});}
}
