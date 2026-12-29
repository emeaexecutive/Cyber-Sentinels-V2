import {NextResponse} from "next/server";
import {checkRequestRateLimit} from "@/lib/security";
import {commercialBody,commercialRequestOrigin,requireCommercialTenant} from "@/lib/commercial/server";
import {commercialTestCheckout} from "@/lib/commercial/checkout";
export async function POST(request:Request){
 const limited=checkRequestRateLimit({req:request,route:"/api/commercial/checkout",limit:10,windowMs:60000});if(limited)return limited;
 try{const origin=commercialRequestOrigin(request),c=await requireCommercialTenant(request),body=await commercialBody(request);return NextResponse.json(await commercialTestCheckout(c.tenantId,c.user.id,body,origin),{headers:{"cache-control":"no-store"}});}
 catch(e){const error=e as {status?:number;code?:string};return NextResponse.json({error:error.code??"COMMERCIAL_CHECKOUT_UNAVAILABLE"},{status:error.status??503,headers:{"cache-control":"no-store"}});}
}
