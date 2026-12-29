import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from '@playwright/test';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
const fixture=JSON.parse(await readFile('tests/fixtures/commercial-dashboard.json','utf8'));
const bundle=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{CommercialDashboard}from'./components/commercial/dashboard';const p=new URL(location.href).searchParams;createRoot(document.getElementById('root')).render(<CommercialDashboard summary={window.fixture} locale={p.get('lang')==='es'?'es':'en'} founder={p.get('view')==='founder'}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,outfile:'dashboard.js',platform:'browser',format:'iife',jsx:'automatic'});
const js=bundle.outputFiles.find(x=>x.path.endsWith('.js')).text,css=bundle.outputFiles.find(x=>x.path.endsWith('.css')).text;
const out='artifacts/execution27/screenshots';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});const checks=[];
try{
 for(const view of ['customer','founder'])for(const locale of ['en','es'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1')return route.abort();
   if(url.pathname==='/dashboard.js')return route.fulfill({contentType:'application/javascript',body:js});
   if(url.pathname==='/dashboard.css')return route.fulfill({contentType:'text/css',body:css});
   if(url.pathname==='/api/commercial/portal')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'SYNTHETIC_TEST_PROVIDER_UNAVAILABLE'})});
   return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/dashboard.css"></head><body style="margin:0;background:#070e16"><div id="fixture-label" style="background:#283723;color:#d9ebbf;padding:10px 20px;font:12px Arial">${locale==='es'?'CAPTURA DE PRUEBA — datos sintéticos; no es una sesión autenticada alojada':'SCREENSHOT FIXTURE — synthetic data; not a hosted authenticated session'}</div><div id="root"></div><script>window.fixture=${JSON.stringify(fixture).replaceAll('<','\\u003c')}</script><script src="/dashboard.js"></script></body></html>`});
  });
  await page.goto(`http://127.0.0.1:17427/dashboard?lang=${locale}&view=${view}`);
  await page.getByRole('heading',{name:locale==='es'?(view==='founder'?'Inteligencia comercial':'Tu resumen comercial'):(view==='founder'?'Commercial intelligence':'Your commercial overview'),exact:true}).waitFor();
  assert.equal(await page.locator('main').getAttribute('lang'),locale);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.getByRole('img').count(),1);assert.ok(await page.getByRole('img').evaluate(e=>e.getBoundingClientRect().height>40));
  const model=page.getByTestId('commercial-model'),before=await model.textContent();
  await page.getByLabel(locale==='es'?'Clientes':'Customers',{exact:true}).fill('20');assert.notEqual(await model.textContent(),before);
  for(const label of locale==='es'?['Coste mensual del proveedor (€)','Coste mensual de infraestructura (€)','Coste mensual de soporte (€)','Tarifa adicional de Billing (%)']:['Monthly provider cost (€)','Monthly infrastructure cost (€)','Monthly support cost (€)','Additional Billing fee (%)'])await page.getByLabel(label,{exact:true}).fill(label.includes('Billing')?'0.7':'100');
  assert.ok((await model.textContent()).includes('%'));assert.ok((await page.getByText(locale==='es'?'No hay una fuente autenticada de facturas reales conectada.':'No authenticated live invoice source is connected.',{exact:false}).count())>0);
  if(view==='customer'){
   await page.getByRole('button',{name:locale==='es'?'Abrir el portal de facturación de prueba':'Open existing test billing portal',exact:true}).click();
   await page.getByRole('alert').waitFor();
  }
  assert.deepEqual(errors,[]);await page.screenshot({path:`${out}/${view}-${locale}-${width}.png`,fullPage:true});checks.push({view,locale,width,status:'PASS_COMPONENT_FIXTURE',noHorizontalOverflow:true,interactiveScenario:true,liveRevenueNotReplacedBySimulation:true,hostedAuthenticatedSession:'NOT_RUN'});await page.close();
 }
}finally{await browser.close();}
await writeFile('artifacts/execution27/browser-receipt.json',JSON.stringify({status:'PASS_COMPONENT_RENDER_FIXTURES',classification:fixture.fixtureClassification,checks,actualProviderCall:'NOT_RUN',authentication:'COVERED_SEPARATELY_BY_SERVER_BOUNDARY_TESTS_NOT_BY_THESE_SCREENSHOTS'},null,2));
console.log(JSON.stringify({status:'PASS',checks:checks.length,output:out,scope:'COMPONENT_FIXTURES_NOT_HOSTED_AUTH_PROOF'}));
