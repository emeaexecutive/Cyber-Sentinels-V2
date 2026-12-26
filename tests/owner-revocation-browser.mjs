import assert from 'node:assert/strict';
import { build } from 'esbuild';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
const root=path.resolve(import.meta.dirname,'..');
const code=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{OwnerCredentialRevocationPanel}from'./components/owner-credential-revocation-panel';createRoot(document.getElementById('root')).render(React.createElement(OwnerCredentialRevocationPanel,{entityId:'agent:original',enterpriseId:'tenant',credentials:[{credentialId:'98d8e319-d186-409b-b13c-919cf84f01e2',state:'ACTIVE'}]}));`,resolveDir:root,loader:'tsx'},bundle:true,format:'iife',platform:'browser',write:false,jsx:'automatic'});
const server=http.createServer((request,response)=>{response.setHeader('content-type','text/html');response.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script>'+code.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});const results=[];
try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  for(const mode of ['normal','already-revoked','uncertain']){
   const page=await browser.newPage({viewport});let writes=0,reads=0,state=mode==='already-revoked'?'REVOKED':'ACTIVE';
   await page.route('**/api/operational-entities/**/owner-revocation*',async route=>{
    const request=route.request();assert.equal(request.headers()['x-enterprise-id'],'tenant');
    if(request.method()==='POST'){writes++;const body=request.postDataJSON();assert.equal(body.credentialId,body.confirmation);state='REVOKED';}
    else reads++;
    const snapshot={credential:{state,credential_id:'98d8e319-d186-409b-b13c-919cf84f01e2',revoked_at:state==='REVOKED'?'2026-12-26T10:00:00Z':null},audit:{digestStatus:'RECORDED',signatureStatus:'NOT_VERIFIED'}};
    await route.fulfill({status:request.method()==='POST'&&mode==='uncertain'?503:200,json:{ok:!(request.method()==='POST'&&mode==='uncertain'),snapshot,canonicalReevaluation:'TRIGGERED'}});
   });
   await page.goto(`http://127.0.0.1:${server.address().port}`);
   const button=page.getByRole('button',{name:'Revoke this credential'});await button.waitFor();assert.equal(await button.isDisabled(),true);
   await page.getByLabel('Type the full credential ID').fill('98d8e319-d186-409b-b13c-919cf84f01e2');
   await page.getByLabel('Reason',{exact:true}).fill('explicit owner fixture');await button.click();
   await page.getByRole('status').filter({hasText:mode==='uncertain'?'reconciliation':mode==='already-revoked'?'Already revoked':'Persisted state: REVOKED'}).waitFor();
   assert.equal(await button.isDisabled(),true);assert.equal(writes,mode==='already-revoked'?0:1);
   await page.getByRole('button',{name:'Refresh persisted state'}).click();await page.getByRole('status').filter({hasText:'Persisted state: REVOKED'}).waitFor();
   assert.equal(writes,mode==='already-revoked'?0:1);assert.ok(reads>=2);
   results.push({viewport,mode,passed:true,writes,reads});await page.close();
  }
 }
 console.log(JSON.stringify({scope:'LOCAL_MOCKED_INTERFACE_NOT_HOSTED_ACCEPTANCE',cases:results}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
