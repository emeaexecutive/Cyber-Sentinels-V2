import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync('app/api/employment/decisions/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function route(){
  let writes=0;
  class ApiError extends Error{constructor(message,status,code){super(message);this.status=status;this.code=code;}}
  const response=(body,status)=>Response.json(body,{status});
  const mocks={
    '@/src/lib/trust-architecture/http':{architectureCorrelationId:()=>crypto.randomUUID(),assertArchitectureMutation:()=>{},architectureContext:async()=>({enterpriseId:'synthetic:tenant',user:{id:'synthetic:owner'},role:'owner'}),architectureResponse:response,architectureFailure:error=>response({code:error.code},error.status??500),TrustArchitectureApiError:ApiError},
    '@/src/lib/employment/decision-service':{recordEmploymentDecision:async()=>{writes++;return {};},listEmploymentDecisionEvents:async()=>[]},
  };
  const helperSource=ts.transpileModule(readFileSync('src/lib/scope-continuity/http.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const helperModule={exports:{}};
  new Function('require','module','exports',helperSource)(id=>{assert.equal(id,'../trust-architecture/http.ts');return mocks['@/src/lib/trust-architecture/http'];},helperModule,helperModule.exports);
  mocks['@/src/lib/scope-continuity/http']=helperModule.exports;
  const loadedModule={exports:{}};new Function('require','module','exports',source)(id=>{assert.ok(id in mocks);return mocks[id];},loadedModule,loadedModule.exports);
  return {post:loadedModule.exports.POST,writes:()=>writes};
}
test('chunked and falsely small length requests are cancelled at the byte limit before persistence',async()=>{
  for(const headers of [{},{'content-length':'1'}]){
    const selected=route();let cancelled=false;
    const body=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(16000));controller.enqueue(new Uint8Array(16001));},cancel(){cancelled=true;}});
    const result=await selected.post(new Request('https://synthetic.invalid/api/employment/decisions',{method:'POST',headers,body,duplex:'half'}));
    assert.equal(result.status,413);assert.equal((await result.json()).code,'PAYLOAD_TOO_LARGE');assert.equal(selected.writes(),0);assert.equal(cancelled,true);
  }
});
test('a valid multibyte JSON body at exactly32000bytes retains the actual decision path',async()=>{
  const selected=route();const body=JSON.stringify({padding:'é'.repeat((32000-JSON.stringify({padding:''}).length)/2)});
  assert.equal(Buffer.byteLength(body),32000);
  const result=await selected.post(new Request('https://synthetic.invalid/api/employment/decisions',{method:'POST',body}));
  assert.equal(result.status,201);assert.equal(selected.writes(),1);
});
