import assert from 'node:assert/strict';import test from 'node:test';
import {websiteOnlyProfile,qualifyDockerHttp} from '../tools/docker-profile.mjs';
const html=()=>({response:new Response('',{headers:{'content-type':'text/html'}}),text:'<!doctype html><main><h1>Website</h1></main>'});
const denied=()=>({response:new Response('',{status:503}),text:'Protected surface unavailable.'});
const json=(value,status=200)=>({response:new Response('',{status}),text:JSON.stringify(value)});
const website=()=>({websiteOnly:true,health:html(),homepage:html(),healthApi:denied(),openApi:denied(),ready:denied()});
test('Docker website profile requires public liveness and all three private API denials',()=>{
 assert.equal(qualifyDockerHttp(website()).privateApiBoundary,true);
 for(const key of ['healthApi','openApi','ready'])assert.throws(()=>qualifyDockerHttp({...website(),[key]:json({status:'READY'})}));
 assert.throws(()=>qualifyDockerHttp({...website(),homepage:denied()}));
 assert.throws(()=>qualifyDockerHttp({...website(),ready:{...denied(),text:'unexpected data'}}));
});
test('Docker platform profile retains liveness, populated OpenAPI and readiness validation',()=>{
 const input={websiteOnly:false,health:json({status:'ok',probe:'liveness'}),homepage:html(),openApi:json({openapi:'3.1.0',paths:{'/test':{}}}),ready:json({status:'NOT_READY',reasonCode:'DEPENDENCY_UNAVAILABLE'},503)};
 assert.equal(qualifyDockerHttp(input).profile,'PLATFORM');
 assert.throws(()=>qualifyDockerHttp({...input,openApi:json({openapi:'3.1.0',paths:{}})}));
 assert.throws(()=>qualifyDockerHttp({...input,ready:json({status:'READY'},503)}));
 assert.throws(()=>qualifyDockerHttp({...input,health:denied()}));
});
test('Docker profile selection is pinned to source, not a bypass environment variable',()=>{
 assert.equal(websiteOnlyProfile('const WEBSITE_RELEASE_ONLY = true;'),true);
 assert.equal(websiteOnlyProfile('const WEBSITE_RELEASE_ONLY = false;'),false);
 assert.equal(websiteOnlyProfile('/* full platform source */'),false);
 assert.throws(()=>websiteOnlyProfile('const WEBSITE_RELEASE_ONLY = environment;'));
 assert.throws(()=>websiteOnlyProfile('const WEBSITE_RELEASE_ONLY = true;\nconst WEBSITE_RELEASE_ONLY = false;'));
});
