import assert from 'node:assert/strict';

// Approved f110e0b5 homepage, unchanged in this candidate. Keep the
// action/authority/decision/evidence boundaries; obsolete five-block marketing
// copy is not the release contract.
export function assertApprovedHomepage(source) {
  assert.equal((source.match(/<section\b/g) ?? []).length, 2);
  assert.equal((source.match(/<AgentLinks locale=\{locale\} \/>/g) ?? []).length, 1);
  assert.equal((source.match(/<Link\s/g) ?? []).length, 5);
  assert.equal((source.match(/brand-primary-action/g) ?? []).length, 1);
  assert.equal((source.match(/brand-secondary-action/g) ?? []).length, 1);
  for (const phrase of ['Operational Trust Intelligence\u2122',
    'Before an AI agent acts, prove it has the authority to do so.',
    'Cyber Sentinels checks whether AI agents are authorised to act and keeps a record of each decision.',
    'Identity is not authority.', 'Illustrative example', 'Requested action',
    'Identity', 'Authority', 'Policy decision', 'Evidence stored', 'Receipt created',
    'Decision evidence and Replay', 'Trust Memory\u2122']) {
    assert.ok(source.includes(phrase), `Missing approved homepage boundary: ${phrase}`);
  }
  assert.match(source, /ALLOW \u00b7 REVIEW \u00b7 DENY/);
  assert.match(source, />DENY<\/span>/);
  assert.match(source, /Replay \{isSpanish \? "disponible" : "available"\}/);
  assert.doesNotMatch(source, /<InteractiveTrustWalkthrough|<DecisionFlow|<ArchitectureBlock|<ComparisonCard|<LifecycleDiagram|<Timeline/);
  assert.doesNotMatch(source, /Production promotion is pending|Staging V2|Private Beta|Enterprise Pilot Ready/);
}

export function homepageDestinations(locale='en') {
  const p=locale==='es'?'/es':'';
  return [p+'/enterprise-access?intent=demo',
    locale==='es'?'/es/unavailable?path=%2Fdevelopers%2Fdocs':'/developers/docs',
    ...['/platform/kya','/tenente-swarm#lookout','/tenente-swarm','/platform#replicant','/platform#cipher',
      '/tenente-swarm#alsamora','/tenente-swarm#viacamp','/tenente-swarm#chiriveta','/tenente-swarm/torch-code',
      '/platform#agent-authority','/verification-replay','/trust#trust-memory'].map(path=>p+path)];
}
