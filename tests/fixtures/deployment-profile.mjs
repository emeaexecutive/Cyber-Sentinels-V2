import assert from 'node:assert/strict';
import path from 'node:path';

// Test coverage only: the published website profile remains the default. Auth
// unit suites explicitly exercise the dormant platform branch beneath the
// publication barrier, retaining every approval/recovery/logout assertion.
// No application file or authentication branch is rewritten on disk.
export function fixtureDeploymentSource(filename, source, profile = 'published') {
  assert.ok(['published', 'platform-auth-unit'].includes(profile));
  if (profile === 'published' || !['middleware.ts','website-publication.ts'].includes(path.basename(filename))) return source;
  const flag = path.basename(filename)==='middleware.ts' ? 'const WEBSITE_RELEASE_ONLY = true;' : 'export const PUBLIC_WEBSITE_ONLY = true;';
  assert.equal(source.split(flag).length, 2, 'Expected exactly one website publication flag');
  return source.replace(flag, flag.replace('true','false'));
}
