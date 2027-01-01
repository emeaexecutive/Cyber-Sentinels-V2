import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
function load(path){
 const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const testModule={exports:{}};
 new Function('require','module','exports',js)(id=>id==='next/link'?{__esModule:true,default:({children,...props})=>require('react').createElement('a',props,children)}:id==='@/lib/search/metadata'?{publicSocialMetadata:()=>({})}:id==='@/lib/i18n/public-locales'?{publicPageAlternates:()=>({})}:id==='@/src/components/consent/PrivacyPageContent'?{PrivacyPageContent:()=>require('react').createElement('div',null,'privacy notice is under review',require('react').createElement('a',{href:'/privacy/preferences'},'preferences'))}:require(id),testModule,testModule.exports);
 return testModule.exports;
}
test('draft policy body, subtitle and unapproved contact routing are never published',()=>{
 const {LegalDraftPage}=load('components/legal-draft-page.tsx');
 const html=renderToStaticMarkup(LegalDraftPage({title:'Terms',subtitle:'UNAPPROVED WARRANTY',sections:[{title:'UNAPPROVED JURISDICTION',body:'PRIVATE-CONTACT@example.test'}],links:[['mailto:private@example.test','private']]}));
 assert.doesNotMatch(html,/UNAPPROVED|PRIVATE-CONTACT|private@example/);
 assert.match(html,/approved version has not been published/);
 assert.match(html,/href="\/contact"/);
});
test('public privacy page retains controls without asserting an approved privacy policy',()=>{
 const html=renderToStaticMarkup(load('app/privacy/page.tsx').default());
 assert.match(html,/privacy notice is under review/);assert.match(html,/href="\/privacy\/preferences"/);
 assert.doesNotMatch(html,/processed only|not stored in consent records|privacy@/);
});
test('contact redirects to the existing enquiry path',async()=>{
 const config=(await import('../next.config.mjs')).default;
 const redirect=(await config.redirects()).find(r=>r.source==='/contact');
 assert.equal(redirect.destination,'/enterprise-access?intent=intro_call');assert.equal(redirect.permanent,false);
});

test('public enquiry surfaces use only the founder-approved mailbox',()=>{
 for(const path of ['app/enterprise-access/page.tsx','app/funding/page.tsx']){
  const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');const addresses=source.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)??[];assert.deepEqual([...new Set(addresses)],['emeaexecutive@icloud.com']);
 }
});
test('public enterprise enquiries fail closed to the founder mailbox unless explicitly enabled',()=>{
 const source=readFileSync(new URL('../app/enterprise-access/page.tsx',import.meta.url),'utf8');
 assert.match(source,/const enterpriseFormEnabled = false/);
 assert.match(source,/secure form is not enabled|formulario seguro no está habilitado/);
 assert.match(source,/mailto:emeaexecutive@icloud\.com/);
});
test('website release disables platform execution and background jobs',()=>{
 const middleware=readFileSync(new URL('../middleware.ts',import.meta.url),'utf8');
 const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.match(middleware,/const WEBSITE_RELEASE_ONLY = true/);
 assert.match(middleware,/pathname === "\/api\/consent"/);
 assert.equal(vercel.crons,undefined);
});

test('security due diligence links do not publish or certify draft policy',()=>{
 const {LegalDraftPage}=load('components/legal-draft-page.tsx');
 const draft={title:'Security',subtitle:'UNAPPROVED WARRANTY',sections:[{title:'PRIVATE POLICY',body:'UNAPPROVED'}]};
 const html=renderToStaticMarkup(LegalDraftPage({...draft,showSecurityResources:true}));
 assert.match(html,/approved version has not been published/);
 assert.match(html,/not an approved security policy or certification/);
 assert.doesNotMatch(html,/UNAPPROVED|PRIVATE POLICY/);
 for(const path of ['/enterprise/buyer-documentation','/enterprise/pilot-checklist','/developers/docs','/enterprise-access?intent=trust-team'])assert.ok(html.includes('href="'+path+'"'),path);
 assert.doesNotMatch(renderToStaticMarkup(LegalDraftPage(draft)),/Technical due diligence/);
});
