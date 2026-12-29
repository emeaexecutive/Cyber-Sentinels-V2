/** Separate owner-session client. Operational API keys do not gain billing access. */
export type CommercialPlanId="developer"|"growth"|"business"|"enterprise";
export class CommercialSessionError extends Error{
 constructor(readonly code:string,readonly status:number){super(code);this.name="CommercialSessionError";}
}
export type CommercialSessionOptions={baseUrl:string;enterpriseId?:string;fetch?:typeof globalThis.fetch};
export class CommercialSessionClient{
 private readonly origin:string;private readonly request:typeof globalThis.fetch;
 constructor(private readonly options:CommercialSessionOptions){
  const url=new URL(options.baseUrl);
  if(url.username||url.password||url.search||url.hash||url.pathname!=="/"||url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname)))throw new CommercialSessionError("INVALID_COMMERCIAL_ORIGIN",400);
  if(options.enterpriseId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(options.enterpriseId))throw new CommercialSessionError("INVALID_ENTERPRISE_ID",400);
  this.origin=url.origin;this.request=options.fetch??globalThis.fetch;
 }
 private async call(path:string,body?:Record<string,unknown>){
  const headers:Record<string,string>={accept:"application/json"};if(this.options.enterpriseId)headers["x-enterprise-id"]=this.options.enterpriseId;
  if(body)headers["content-type"]="application/json";
  const response=await this.request(this.origin+path,{method:body?"POST":"GET",headers,credentials:"same-origin",cache:"no-store",redirect:"error",body:body?JSON.stringify(body):undefined});
  if(!response.headers.get("content-type")?.includes("application/json"))throw new CommercialSessionError("COMMERCIAL_SESSION_REQUIRED",401);
  const data=await response.json() as Record<string,unknown>;
  if(!response.ok)throw new CommercialSessionError(typeof data.error==="string"?data.error:"COMMERCIAL_SESSION_REQUIRED",response.status);
  return data;
 }
 summary(){return this.call("/api/commercial/summary");}
 testCheckout(input:{plan:CommercialPlanId;interval:"month"|"year";requestId:string}){return this.call("/api/commercial/checkout",input);}
 testPortal(){return this.call("/api/commercial/portal",{});}
}
