import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {publicApiOpenApi} from '../lib/public-api/v1/openapi.ts';
import {harness} from './fixtures/sign-out-session.mjs';

test('only exact additional public pages admit safe reads; mutation methods remain denied',async()=>{
 const h=harness();
 for(const path of ['/trust-principles','/verification-receipts','/privacy/cookies','/es/privacy/cookies']){
  for(const method of ['GET','HEAD'])assert.equal((await h.guard(path,{},method)).status,200,path);
  for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal((await h.guard(path,{},method)).status,503,path);
 }
 for(const path of ['/es/trust-principles','/es/verification-receipts']){
  const response=await h.guard(path);assert.equal(response.status,307);
  const location=new URL(response.headers.get('location'));assert.equal(location.pathname,'/es/unavailable');assert.equal(location.searchParams.get('path'),path.slice(3));
  assert.equal((await h.guard(path,{},'POST')).status,503);
 }
 assert.deepEqual(h.calls,[]);
});

test('static public documents are exact GET/HEAD assets, not an enabled API or wildcard',async()=>{
 const h=harness();
 for(const path of ['/documents/cyber-sentinels-operational-trust-whitepaper-v1.pdf','/documents/cyber-sentinels-public-api.openapi.json']){
  for(const method of ['GET','HEAD'])assert.equal((await h.guard(path,{},method)).status,200,path);
  for(const method of ['POST','PUT','DELETE'])assert.equal((await h.guard(path,{},method)).status,503,path);
 }
 for(const path of ['/documents/private.pdf','/documents/unknown.openapi.json','/documents/cyber-sentinels-public-api.openapi.json/private','/api/v1/openapi.json','/api/health','/api/ready','/login','/admin','/dashboard','/api/v1/agents']){
  for(const method of ['GET','HEAD','POST','DELETE']){
   const response=await h.guard(path,{},method);assert.equal(response.status,503,path);assert.notEqual(response.headers.get('x-middleware-next'),'1',path);
  }
 }
 assert.deepEqual(h.calls,[]);
 for(const path of ['/','/platform/kya','/privacy','/es/privacy','/es/login','/es/unavailable?path=%2Flogin'])for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal((await h.guard(path,{},method)).status,503,path);
 assert.deepEqual(JSON.parse(readFileSync('public/documents/cyber-sentinels-public-api.openapi.json','utf8')),publicApiOpenApi);
 assert.equal(readFileSync('public/documents/cyber-sentinels-operational-trust-whitepaper-v1.pdf').subarray(0,5).toString(),'%PDF-');
});

test('verified contact alias preserves locale and query on the public destination only',async()=>{
 const h=harness();
 for(const prefix of ['','/es']){
  const response=await h.guard(prefix+'/contact?source=retained');assert.equal(response.status,307);
  const location=new URL(response.headers.get('location'));assert.equal(location.pathname,prefix+'/enterprise-access');assert.equal(location.searchParams.get('source'),'retained');assert.equal(location.searchParams.get('intent'),'intro_call');
  assert.equal((await h.guard(prefix+'/contact',{},'POST')).status,503);
 }
 assert.deepEqual(h.calls,[]);
});

test('website presentation omits unpublished and protected destinations rather than redirecting promised workflows',()=>{
 const h=harness();const {default:Link}=h.load('components/public-website-link.tsx');
 for(const href of ['/login','/login?next=/help','/es/unavailable?path=%2Flogin','/demo','/demo/hiring-attack','/design-partner','/enterprise/trust-platform','/ai-governance','/transparency','/about/future-of-trust','/developers/api-keys','/dashboard','/api/v1/openapi.json'])assert.equal(renderToStaticMarkup(Link({href,children:'Retained label'})),'',href);
 for(const href of ['/trust-principles','/verification-receipts','/privacy/cookies','/es/privacy/cookies','/trust','/enterprise-access','/documents/cyber-sentinels-public-api.openapi.json'])assert.match(renderToStaticMarkup(Link({href,children:'Retained label'})),/<a /,href);
 const platform=harness({deploymentProfile:'platform-auth-unit'}).load('components/public-website-link.tsx').default;
 assert.match(renderToStaticMarkup(platform({href:'/login',children:'Sign In'})),/href="\/login"/);
});

test('shared privacy-policy view has a reviewed locale mapping; English-only pages use explicit fallback',()=>{
 const h=harness();const i=h.load('lib/i18n/public-locales.ts');
 assert.equal(i.getPublishedPublicEquivalents('/privacy/cookies').es,'/es/privacy/cookies');
 assert.equal(i.resolveSpanishRequestPath('/es/privacy/cookies').kind,'translated');
 for(const p of ['/trust-principles','/verification-receipts'])assert.equal(i.resolveSpanishRequestPath('/es'+p).kind,'unavailable');
 assert.equal(i.publicEnglishFallbackHref('/trust-principles'),'/trust-principles');
 assert.equal(i.publicEnglishFallbackHref('//untrusted.example'),'/');
 assert.equal(i.localizedPublicHref('/contact?source=kept#contact','es'),'/es/enterprise-access?source=kept&intent=intro_call#contact');
});
