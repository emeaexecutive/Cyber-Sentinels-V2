import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

test('normal controlled onboarding binds both new agents to the authenticated enterprise owner',async()=>{
  const source=ts.transpileModule(readFileSync('lib/onboarding/controlled-agent-alpha.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  for(let attempt=0;attempt<2;attempt++){
    const tenant=randomUUID(),user={id:randomUUID()},cookieClient={},registered=[];
    const db={from(table){const query={select(){return query;},eq(){return query;},order(){return query;},limit(){return query;},ilike(){return query;},update(){return query;},
      async maybeSingle(){return {error:null,data:table==='trust_workspaces'?{id:tenant,name:'Synthetic enterprise'}:table==='workspace_members'?{id:randomUUID()}:table==='trust_policy_versions'?{active:true}:null};},
      then(resolve){return Promise.resolve({data:null,error:null}).then(resolve);}};return query;}};
    const contract={contractId:randomUUID(),subject:{id:`agent-alpha:${tenant}`},revocationState:'active',expiresAt:new Date(Date.now()+60000).toISOString(),canDelegate:true,maximumDelegationDepth:1,authorityScope:{permittedTargets:['repository:a','repository:b']}};
    const mocks={
      'server-only':{},
      '@/lib/operational-entities/delegated-authority-server':{registerCanonicalNativeAgent:async(context,input)=>registered.push({context,input})},
      '@/lib/supabase/service-role':{createServiceRoleClient:()=>db},
      '@/src/lib/trust-architecture/service':{createTrustPolicy:()=>assert.fail('existing policy retained')},
      '@/src/lib/trust-fabric/repository':{enterpriseTrustFabricRepository:()=>({contracts:async()=>[contract]})},
      '@/src/lib/trust-fabric/validation':{validateTrustContract:()=>assert.fail('existing authority retained')},
      '@/src/lib/trust-core/hash':{},
    };
    const loadedModule={exports:{}};
    new Function('require','module','exports',source)(id=>{assert.ok(id in mocks,`Unexpected dependency ${id}`);return mocks[id];},loadedModule,loadedModule.exports);
    const result=await loadedModule.exports.ensureControlledAgentAlpha({supabase:cookieClient,user});
    assert.equal(result.enterpriseId,tenant);
    assert.equal(registered.length,2);
    for(const {context,input} of registered){assert.equal(context.enterpriseId,tenant);assert.equal(context.user,user);assert.equal(context.supabase,cookieClient);assert.equal(input.accountableOwnerId,user.id);assert.equal(input.organizationReference,`workspace:${tenant}`);}
    assert.deepEqual(registered.map(value=>value.input.displayReference),['Agent Alpha','Agent Beta']);
  }
});
