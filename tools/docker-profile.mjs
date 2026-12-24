import assert from 'node:assert/strict';

export function websiteOnlyProfile(source) {
  const flags=[...source.matchAll(/^const WEBSITE_RELEASE_ONLY = (true|false);$/gm)];
  assert.ok(flags.length<=1,'Ambiguous publication profile');
  if(!flags.length){assert.ok(!source.includes('WEBSITE_RELEASE_ONLY'),'Unsupported publication profile');return false;}
  return flags[0][1]==='true';
}

export function qualifyDockerHttp({websiteOnly,health,homepage,healthApi,openApi,ready}) {
  assert.equal(homepage.response.status,200,'Public homepage must be live');
  assert.match(homepage.response.headers.get('content-type')??'',/text\/html/);
  assert.match(homepage.text,/<(?:!doctype|html|main|h1)/i);
  if(websiteOnly){
    assert.equal(health.response.status,200,'Website liveness uses the public homepage');
    for(const result of [healthApi,openApi,ready]){
      assert.equal(result.response.status,503,'Website profile must not expose platform APIs');
      assert.equal(result.text.trim(),'Protected surface unavailable.');
    }
    return {profile:'WEBSITE_ONLY',openApiRoutes:0,readyStatus:503,reason:'WEBSITE_RELEASE_ONLY',privateApiBoundary:true};
  }
  assert.equal(health.response.status,200);
  const body=JSON.parse(health.text);assert.equal(body.status,'ok');assert.equal(body.probe,'liveness');
  assert.equal(openApi.response.status,200);
  const api=JSON.parse(openApi.text);assert.ok(api.openapi&&api.paths&&Object.keys(api.paths).length);
  const status=JSON.parse(ready.text);
  if(ready.response.status===200)assert.equal(status.status,'READY');
  else{assert.equal(ready.response.status,503);assert.ok(status.reasonCode&&['NOT_READY','BLOCKED'].includes(String(status.status)));}
  return {profile:'PLATFORM',openApiRoutes:Object.keys(api.paths).length,readyStatus:ready.response.status,reason:status.reasonCode||'READY',privateApiBoundary:false};
}
