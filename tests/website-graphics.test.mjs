import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {harness} from './fixtures/sign-out-session.mjs';

test('actual website middleware delivers exact public graphics without Auth or database calls',async()=>{
 const h=harness();
 const {publicWebsiteGraphics}=h.load('lib/navigation/public-graphics.ts');
 for(const path of publicWebsiteGraphics)for(const method of ['GET','HEAD']){
  const response=await h.guard(path,{},method);
  assert.equal(response.status,200,method+' '+path);
  assert.equal(response.headers.get('x-middleware-next'),'1',path);
 }
 assert.deepEqual(h.calls,[]);
});

test('graphic delivery does not expose protected paths, arbitrary suffixes or mutations',async()=>{
 const h=harness();
 for(const path of ['/admin/report.png','/api/v1/agents.png','/uploads/private.png','/unknown.png','/kya-ai-agent-trust-flow.png/private','/es/kya-ai-agent-trust-flow.png']){
  const response=await h.guard(path);
  assert.ok([307,404,503].includes(response.status),path);
  assert.notEqual(response.headers.get('x-middleware-next'),'1',path);
 }
 for(const method of ['POST','PUT','DELETE'])assert.equal((await h.guard('/kya-ai-agent-trust-flow.png',{},method)).status,503);
 for(const path of ['/dashboard','/api/v1/incidents','/admin'])assert.equal((await h.guard(path)).status,503);
 assert.deepEqual(h.calls,[]);
});

test('every shipped public graphic has an exact catalog entry; approved KYA pixels remain unchanged',()=>{
 const {publicWebsiteGraphics}=harness().load('lib/navigation/public-graphics.ts');
 const walk=(dir)=>readdirSync(new URL('../public/'+dir,import.meta.url),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+e.name+'/'):[dir+e.name]);
 for(const path of walk('').filter(p=>/\.(?:png|jpe?g|svg|webp|gif|avif|ico)$/i.test(p)))assert.ok(publicWebsiteGraphics.includes('/'+path),path);
 const png=readFileSync(new URL('../public/kya-ai-agent-trust-flow.png',import.meta.url));
 assert.equal(createHash('sha256').update(png).digest('hex'),'abdace2668833639f32dbf4331928a737ff93c655172280b9a5ba0826b2fe7e8');
 assert.equal(png.readUInt32BE(16),1254);assert.equal(png.readUInt32BE(20),1254);
});
