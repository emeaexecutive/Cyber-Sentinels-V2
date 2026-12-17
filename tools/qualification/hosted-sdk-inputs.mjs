import crypto from 'node:crypto';
import {boundedResponseJson} from './hosted-runner-boundaries.mjs';
const publicFields=['agent_id','operational_entity_id','credential_id','manifest_id','binding_id','authority_id','review_reference','decision_id','transaction_id','receipt_id','replay_id','correlation_id','decision','status','code','evidence_independence','independent_destination_evidence'];
export function summarizePublicResponse(body){const result={};for(const field of publicFields){const value=body?.[field];if(typeof value==='boolean'||typeof value==='string'&&value.length<=240&&/^[A-Za-z0-9_.:/-]+$/.test(value))result[field]=value;}const code=body?.error?.code;if(typeof code==='string'&&/^[A-Z][A-Z0-9_]{2,79}$/.test(code))result.error_code=code;return result;}
export function bindQualificationOwner(source,context){if(context.ownerId!=='13e7c241-e918-4bd5-96a2-e6f83a97d757'||context.tenantId!=='04d9e415-235b-4e73-b394-4c856a3e51d4')throw Error('DESIGNATED_QUALIFICATION_OWNER_REQUIRED');const needle='owner_reference: "owner:gamma-customer"';if(source.split(needle).length!==2)throw Error('REVIEWED_OWNER_FIXTURE_SHAPE_CHANGED');return source.replace(needle,'owner_reference: '+JSON.stringify(context.ownerId));}
const runtimeNames=new Set(['PATH','PATHEXT','SYSTEMROOT','WINDIR','COMSPEC','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','HOMEDRIVE','HOMEPATH','NVM_HOME','NVM_SYMLINK','LANG','LC_ALL','TERM','TERM_PROGRAM','COLORTERM','NO_COLOR','FORCE_COLOR','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS']);
export function customerExecutionEnvironment(input){const result={};for(const [name,value]of Object.entries(input)){if(runtimeNames.has(name.toUpperCase())||name==='ACCEPTANCE_TEST_API_KEY'||name==='VERCEL_OIDC_TOKEN')result[name]=value;}return result;}
export function applyCustomerExecutionEnvironment(input=process.env){const retained=customerExecutionEnvironment(input);for(const name of Object.keys(input))if(!Object.hasOwn(retained,name))delete input[name];return Object.keys(retained).filter(n=>n==='ACCEPTANCE_TEST_API_KEY'||n==='VERCEL_OIDC_TOKEN');}

export async function executeRecordedRequest(input,init,receipts,fetchImpl){
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 const row={method:init.method??'GET',path:url.pathname,status:null,requestId:null,requestDigest:crypto.createHash('sha256').update(typeof init.body==='string'?init.body:'').digest('hex'),responseDigest:null,responseSummary:{}};
 const started=Date.now();receipts.push(row);
 try{
  const response=await fetchImpl(input,init);row.status=response.status;row.requestId=response.headers.get('x-request-id')??response.headers.get('x-vercel-id');
  try{const parsed=await boundedResponseJson(response.clone());row.responseDigest=parsed.digest;row.responseSummary=summarizePublicResponse(parsed.value);}
  catch{row.error='RESPONSE_DECODING_REJECTED';void response.body?.cancel().catch(()=>{});throw Error('RESPONSE_DECODING_REJECTED');}
  return response;
 }catch(error){row.error??='REQUEST_FAILED_OR_TIMED_OUT';throw error;}
 finally{row.elapsedMs=Date.now()-started;}
}
