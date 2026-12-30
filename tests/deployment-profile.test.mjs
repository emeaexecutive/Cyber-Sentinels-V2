import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fixtureDeploymentSource} from './fixtures/deployment-profile.mjs';
import {harness} from './fixtures/sign-out-session.mjs';

test('published profile keeps source bytes and denies platform access even for a signed-in fixture', async()=>{
 const source=readFileSync('middleware.ts','utf8');
 assert.equal(fixtureDeploymentSource('middleware.ts',source),source);
 const h=harness();await h.client().auth.signInWithPassword({email:'fixture@example.test',password:'fixture-password'});
 const before=h.calls.length;
 for(const path of ['/dashboard','/api/operational-entities','/api/v1/workloads/agent:1/decisions']){
  const r=await h.guard(path);assert.equal(r.status,503);assert.equal(r.headers.get('x-middleware-next'),null);
 }
 assert.ok(h.calls.slice(before).every(call=>!call.method||call.method==='GET'),
  'Existing session revalidation may read Auth; blocked platform access must not mutate it');
});

test('platform-auth unit profile alters only the fixture publication flag, never authentication code',()=>{
 const source=readFileSync('middleware.ts','utf8');
 const unit=fixtureDeploymentSource('middleware.ts',source,'platform-auth-unit');
 assert.equal(unit.replace('const WEBSITE_RELEASE_ONLY = false;','const WEBSITE_RELEASE_ONLY = true;'),source);
 assert.equal(fixtureDeploymentSource('other.ts',source,'platform-auth-unit'),source);
 assert.throws(()=>fixtureDeploymentSource('middleware.ts','unexpected source','platform-auth-unit'));
 assert.throws(()=>fixtureDeploymentSource('middleware.ts',source,'unknown'));
 assert.equal(readFileSync('middleware.ts','utf8'),source,'Application source remains untouched');
});
