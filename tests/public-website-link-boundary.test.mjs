import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import nextConfig from '../next.config.mjs';
import {harness} from './fixtures/sign-out-session.mjs';

test('all rendered public EN/ES main links respect the actual website-only middleware boundary',async t=>{
 const en=harness({publicSupabaseConfigured:false}),es=harness({locale:'es',publicSupabaseConfigured:false});
 const {canonicalPublicRoutes,protectedRoutePrefixes,routeMatchesPrefix}=en.load('lib/navigation/route-visibility.ts');
 const {getPublishedPublicEquivalents}=en.load('lib/i18n/public-locales.ts');
 const source=readFileSync('middleware.ts','utf8');
 const guards=['userPagePrefixes','adminPagePrefixes'].flatMap(name=>[...source.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`))[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]));
 const targets=new Map(),failures=[],redirects=await nextConfig.redirects();let renderedRoutes=0,protectedWorkflowBlockers=0;
 for(const path of canonicalPublicRoutes.flatMap(p=>[p,getPublishedPublicEquivalents(p).es])){
  let directory='app',params={};
  for(const segment of path.split('/').filter(Boolean)){
   if(existsSync(directory+'/'+segment))directory+='/'+segment;
   else {
    const dynamic=readdirSync(directory).find(name=>/^\[[^\]]+\]$/.test(name));
    assert.ok(dynamic,'No source route for '+path);directory+='/'+dynamic;params[dynamic.slice(1,-1)]=segment;
   }
  }
  const h=path==='/es'||path.startsWith('/es/')?es:en;
  const page=h.load(directory+'/page.tsx');
  renderedRoutes++;
  const html=renderToStaticMarkup(await page.default({params:Promise.resolve(params),searchParams:Promise.resolve({})}));
  for(const [,href] of html.matchAll(/<a\b[^>]*href="([^"]+)"/g))if(href.startsWith('/')&&!href.startsWith('//')){const target=href.replaceAll('&amp;','&');if(!targets.has(target))targets.set(target,[]);targets.get(target).push(path);}
 }
 for(const [href,origins] of targets){
  const url=new URL(href,'http://localhost:3000');
  const redirect=redirects.find(r=>r.source===url.pathname&&!r.has);
  const destination=redirect?new URL(redirect.destination,url):url;
  const path=destination.pathname,response=await en.guard(destination.pathname+destination.search);
  if(response.status===503 && routeMatchesPrefix(path,[...protectedRoutePrefixes,...guards])){protectedWorkflowBlockers++;continue;}
  if(response.status>=400)failures.push({href,status:response.status,origins});
 }
 assert.deepEqual(failures,[],'Published links must not point into the website-only block boundary');
 t.diagnostic(JSON.stringify({renderedRoutes,uniqueLocalTargets:targets.size,protectedWorkflowBlockers}));
});

test('static OpenAPI download preserves the contract while the API route remains closed',async()=>{
 const h=harness({publicSupabaseConfigured:false});
 assert.equal((await h.guard('/documents/public-api-v1.openapi.json')).status,200);
 const published=JSON.parse(readFileSync('public/documents/public-api-v1.openapi.json','utf8'));
 assert.deepEqual(published,h.load('lib/public-api/v1/openapi.ts').publicApiOpenApi);
 assert.equal(published.openapi,'3.1.0');
 for(const path of ['/api/v1/openapi.json','/documents/public-api-v1.openapi.json/private','/api/v1/decisions','/api/v1/agents','/api/admin','/private-evidence.png'])assert.equal((await h.guard(path)).status,503,path);
});

test('every declared favicon points to an existing public asset',()=>{
 const layout=readFileSync('app/layout.tsx','utf8'),icons=layout.match(/icons: \{([\s\S]*?)\n  \},/)[1];
 const paths=[...icons.matchAll(/"(\/[^\"]+)"/g)].map(m=>m[1]);assert.ok(paths.length);
 for(const path of paths)assert.ok(existsSync('public'+path),path);
});
