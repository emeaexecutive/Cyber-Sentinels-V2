import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {harness} from './sign-out-session.mjs';

// Approved website-only landing contract: concise entry, illustrative decision,
// complete agent destinations, and deeper evidence links. This does not import
// the full-platform candidate's retired five-section homepage into Production.
export function assertConciseHomeMarkup(html, locale='en') {
 const prefix=locale==='es'?'/es':'';
 assert.equal((html.match(/<h1[ >]/g)??[]).length,1);
 assert.ok((html.match(/<section[ >]/g)??[]).length<=3);
 if(locale==='en'){
  assert.match(html,/Before an AI agent acts, prove it has the authority to do so\./);
  for(const copy of ['Illustrative example','Approve €20,000 payment','Maximum €10,000','Identity is not authority.','Decision evidence and Replay'])assert.ok(html.includes(copy),copy);
 }
 for(const name of ['KYA','LOOKOUT','TENENTE Swarm','REPLICANT','CIPHER'])assert.ok(html.includes(name),name);
 const paths=['/enterprise-access?intent=demo','/developers/docs','/platform/kya','/tenente-swarm#lookout','/tenente-swarm','/platform#replicant','/platform#cipher','/tenente-swarm#alsamora','/tenente-swarm#viacamp','/tenente-swarm#chiriveta','/tenente-swarm/torch-code','/platform#agent-authority','/verification-replay','/trust#trust-memory'];
 const expected=paths.map(p=>prefix+p);
 if(locale==='es'){
  expected[1]='/es/unavailable?path=%2Fdevelopers%2Fdocs';
  assert.match(html,/contenido en ingl/);
 }
 assert.deepEqual([...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(m=>m[1]),expected);
 assert.equal((html.match(/brand-primary-action/g)??[]).length,1);
 assert.equal((html.match(/brand-secondary-action/g)??[]).length,1);
 for(const id of ['know-your-agent','kya-capabilities','agents'])assert.equal((html.match(new RegExp(`id="${id}"`,'g'))??[]).length,1);
 assert.doesNotMatch(html,/Private Beta|guaranteed containment|automatic legal compliance|regulator approval|operational trust control plane/i);
}

export async function assertConciseWebsiteHome(locale='en') {
 const source=readFileSync('app/page.tsx','utf8');
 const html=renderToStaticMarkup(await harness({locale}).load('app/page.tsx').default());
 assertConciseHomeMarkup(html,locale);
 assert.match(readFileSync('app/layout.tsx','utf8'),/Operational Trust Infrastructure/);
 for(const name of ['ComparisonCard','LifecycleDiagram','DecisionFlow','ArchitectureBlock','InteractiveTrustWalkthrough','Timeline'])assert.ok(!source.includes('<'+name),name);
 return {source,html};
}
