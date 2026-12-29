import {performance} from 'node:perf_hooks';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {sovereignFixture} from '../../tests/fixtures/sovereign.mjs';
const h=await sovereignFixture();await h.transition('CONNECTED');const start=performance.now();await h.transition('QUARANTINED');const verified=performance.now();const denied=await h.control.evaluate(h.tenant,'resource:local','EXTERNAL_EFFECT',h.context);const checked=performance.now();assert.equal(denied.allowed,false);
const report={scope:'LOCAL_APPLICATION_CAS_SIGNED_GATEWAY_FIXTURE_NOT_PHYSICAL_CONTAINMENT',sampleN:1,logicalModeTransitionMs:verified-start,firstDeniedEffectCheckMs:checked-start,unauthorizedEffects:0,physicalContainmentLatency:'NOT_RUN',productionChanged:false,at:new Date().toISOString()};await writeFile('artifacts/sovereign-resilience/containment-measurement.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
