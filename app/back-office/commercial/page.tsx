import {founderCommercialPage} from "@/lib/commercial/pages";
export const dynamic="force-dynamic";
export default function Page({searchParams}:{searchParams?:Promise<{lang?:string}>}){return founderCommercialPage(searchParams);}
