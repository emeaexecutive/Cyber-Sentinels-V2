import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {mkdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {agentEvaluation} from './fixtures/agent-evaluation.mjs';
const distribution=values=>{const s=[...values].sort((a,b)=>a-b),p=q=>s[Math.min(s.length-1,Math.ceil(q*s.length)-1)];return {samples:s.length,minMs:s[0],p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:s.at(-1)};};
test('controlled MCP authorization/enforcement workload retains actual effects and three-layer verification',async t=>{
 const workloads=[];
 for(const [name,workers,iterations] of [['sequential',1,20],['concurrent-independent-workers',4,8]]){
  const harnesses=await Promise.all(Array.from({length:workers},()=>agentEvaluation(t))),auth=[],enforcement=[],cpu=process.cpuUsage(),usage=process.resourceUsage(),start=performance.now();
  await Promise.all(harnesses.map(async(h,worker)=>{let last;for(let i=0;i<iterations;i++){const a=performance.now(),run=await h.decide(h.payment({requestId:'benchmark:'+worker+':'+i,amountMinor:1}));auth.push(performance.now()-a);assert.equal(run.decision,'ALLOW');const e=performance.now();await (await h.dispatch(run)).pending;enforcement.push(performance.now()-e);last=run;}
   assert.equal((await h.observe()).financial.effects.length,iterations);const proof=await h.reconstruct(last);assert.equal(proof.report.status,'VERIFIED');assert.equal(proof.report.execution.effectCount,1);assert.equal((await h.treasury.replay(h.tenant)).valid,true);
  }));
  const durationMs=performance.now()-start,used=process.cpuUsage(cpu),after=process.resourceUsage();workloads.push({name,workers,iterationsPerWorker:iterations,authorization:distribution(auth),enforcement:distribution(enforcement),durationMs,throughputEffectsPerSecond:workers*iterations/(durationMs/1000),actualCommittedEffects:workers*iterations,nodeCpuUserMs:used.user/1000,nodeCpuSystemMs:used.system/1000,nodeRssBytes:process.memoryUsage().rss,maxRssKiB:after.maxRSS,voluntaryContextSwitches:after.voluntaryContextSwitches-usage.voluntaryContextSwitches,securityChecksEnabled:true});
 }
 mkdirSync('artifacts/execution26/crypto',{recursive:true});writeFileSync('artifacts/execution26/crypto/mcp-performance.json',JSON.stringify({candidateSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,openssl:process.versions.openssl,environment:'LOCAL_REAL_POSTGRESQL_AUTHENTICATED_LOOPBACK_MCP',workloads,limitations:['Small controlled local workload, not hosted load qualification or SLA','Guarded-path end-to-end latency; not causal marginal overhead against an unguarded baseline','Shared workstation may have competing qualification processes','Node CPU/RSS excludes PostgreSQL server resource use','Database creation and fixture enrollment excluded from timed workload; final read-only reconciliation included','No cache, signature, authority or destination checks disabled']},null,2)+'\n');
});
