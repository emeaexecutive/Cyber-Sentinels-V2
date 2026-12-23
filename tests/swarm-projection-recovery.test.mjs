import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fixture,tenant} from './fixtures/swarm-control.mjs';
import {recoverSwarmProjections,recoverCurrentSwarmProjections} from '../lib/swarm/projection-recovery.ts';
test('Automatic projection recovery retries a partial failure without skipping journal records',async()=>{const h=await fixture();await h.run();const events=(await h.read()).events;let position=0,fail=true;const rows=new Set();const cursor={read:async()=>position,advance:async(expected,next)=>{if(position===expected)position=next;return position;}};const project=async e=>{rows.add(e.digest);if(fail&&e.sequence===2)throw Error('outage');};await assert.rejects(recoverSwarmProjections(tenant,events,cursor,project),/outage/);assert.equal(position,0);fail=false;await recoverSwarmProjections(tenant,events,cursor,project);assert.equal(position,events.length);assert.equal(rows.size,events.length);assert.equal((await recoverSwarmProjections(tenant,events,cursor,project)).projected,0);});
test('Projection recovery rejects foreign or tampered journals before projection',async()=>{const h=await fixture();const events=(await h.read()).events;const cursor={read:async()=>0,advance:async()=>0};await assert.rejects(recoverSwarmProjections('other',events,cursor,async()=>assert.fail('side effect')));events[0].details.forged=true;await assert.rejects(recoverSwarmProjections(tenant,events,cursor,async()=>assert.fail('side effect')));});


test('concurrent projector advances during journal loading without invalidating an earlier cursor snapshot',async()=>{
 const h=await fixture();const first=(await h.read()).events;let position=0,release,entered;
 const loading=new Promise(resolve=>{entered=resolve;});const pause=new Promise(resolve=>{release=resolve;});
 const projected=[];const cursor={read:async()=>position,advance:async(expected,next)=>{if(position===expected)position=next;return position;}};
 const pending=recoverCurrentSwarmProjections(tenant,async()=>{entered();await pause;return (await h.read()).events;},cursor,async event=>{projected.push(event.sequence);});
 await loading;
 await h.run();const latest=(await h.read()).events;assert.ok(latest.length>first.length);
 await recoverCurrentSwarmProjections(tenant,async()=>latest,cursor,async()=>{});
 assert.equal(position,latest.length);release();
 const result=await pending;assert.equal(result.through,latest.length);assert.equal(position,latest.length);
 assert.deepEqual(projected,latest.map(event=>event.sequence));
});

test('cursor captured before missing or truncated journal still fails closed',async()=>{
 const cursor={read:async()=>1,advance:async()=>assert.fail('cannot advance invalid source')};
 await assert.rejects(recoverCurrentSwarmProjections(tenant,async()=>null,cursor,async()=>assert.fail()),/CURSOR_INVALID/);
 await assert.rejects(recoverCurrentSwarmProjections(tenant,async()=>[],cursor,async()=>assert.fail()));
});

test('Projection recovery uses a cursor snapshot captured before the journal read',async()=>{const h=await fixture();await h.run();const current=(await h.read()).events;const snapshot=current.slice(0,-1);let position=0;let reads=0;const cursor={read:async()=>{reads++;return position;},advance:async(expected,next)=>{if(position===expected)position=next;return position;}};const initial=await cursor.read();position=current.length;await recoverSwarmProjections(tenant,snapshot,cursor,async()=>{},100,initial);assert.equal(reads,1);assert.equal(position,current.length);const server=await readFile(new URL('../lib/swarm/evidence-projection-server.ts',import.meta.url),'utf8');assert.match(server,/return recoverCurrentSwarmProjections\(tenantId,\s*async \(\) =>/);});
