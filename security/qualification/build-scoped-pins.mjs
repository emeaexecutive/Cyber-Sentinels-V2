// Builds reviewable SQL from actual read-only Staging catalog captures; no network or apply.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {compareCatalogNames,prepareRelationPins} from './catalog-pins.mjs';
const directory='artifacts/security-repair/';
const read=name=>{const value=JSON.parse(readFileSync(directory+name,'utf8'));if(value.project!=='agpyhygpfmppjkxwcpac')throw Error('WRONG_CATALOG_PROJECT');return value;};
const roots=read('scoped-rpc-catalog.json');
const closure=read('scoped-rpc-function-closure.json');
const tables=read('scoped-relation-trigger-catalog.json');
const recursive=read('scoped-trigger-recursive-function-catalog.json');
const additional=read('scoped-trigger-additional-relations.json');
const native=read('scoped-post-native-migration-catalog.json');
const canonical=read('scoped-canonical-relation-states.json');
const consent=read('scoped-consent-catalog.json');
const definitionMap=new Map();
for(const value of [...closure.rows,...tables.triggerFunctions,...recursive.rows,...additional.triggerFunctions,...native.functions,...consent.functions]){
 if(!/^(public|private|auth)\.[a-z][a-z0-9_]*\([a-z0-9_ ,\[\]]*\)$/.test(value.signature)||!/^\w+$/.test(value.owner)||createHash('sha256').update(value.definition).digest('hex')!==value.definition_sha256)throw Error('INVALID_FUNCTION_PIN');
 const previous=definitionMap.get(value.signature);if(previous&&previous.definition_sha256!==value.definition_sha256)throw Error('INCONSISTENT_CATALOG_CAPTURE');
 definitionMap.set(value.signature,{signature:value.signature,definition_sha256:value.definition_sha256,owner_name:value.owner});
}
const base=readFileSync('security/qualification/scoped-application.sql','utf8');
const forced=new Set([...base.matchAll(/\('([a-z_0-9]+)','[a-z_0-9]+','(?:tenant|owner)',(?:true|false)\)/g)].map(match=>match[1]));
const requiredRelations=new Set([...tables.relations,...additional.relations].map(relation=>relation.name));
const relationMap=new Map(canonical.rows.map(row=>[row.relation_name,row]));
for(const row of consent.relations){
 const previous=relationMap.get(row.relation_name);
 if(previous){
  const names=new Set([row.relation_name]);
  if(!isDeepStrictEqual(prepareRelationPins([previous],forced,names),prepareRelationPins([row],forced,names)))throw Error('INCONSISTENT_CONSENT_RELATION_CAPTURE');
 }
 relationMap.set(row.relation_name,row);requiredRelations.add(row.relation_name);
}
const relations=prepareRelationPins([...relationMap.values()],forced,requiredRelations);
const rootMap=new Map(roots.rows.map(row=>[row.function_name,row]));
if(consent.root.function_name!=='persist_consent_change_v1')throw Error('UNEXPECTED_CONSENT_ROOT');
rootMap.set(consent.root.function_name,consent.root);
const rootRows=[...rootMap.values()].sort((a,b)=>compareCatalogNames(a.function_name,b.function_name));
const functions=[...definitionMap.values()].sort((a,b)=>compareCatalogNames(a.signature,b.signature));
const manifest={status:'PREPARED_NOT_APPLIED_REQUIRES_INDEPENDENT_REVIEW',project:roots.project,roots:rootRows.map(row=>({function_name:row.function_name,signature:row.signature,definition_sha256:row.definition_sha256,owner_name:row.owner})),functionDependencies:functions,relationDependencies:relations};
writeFileSync('security/qualification/scoped-application-pins.json',JSON.stringify(manifest,null,2)+'\n');
const literal=value=>"'"+value.replaceAll("'","''")+"'";
const lines=['-- Exact Staging catalog pins. REVIEW before applying after scoped-application.sql.','-- No credentials, synthetic result objects, Auth-admin grant or Production operation.','begin;',`insert into qualification31.function_dependencies select * from jsonb_populate_recordset(null::qualification31.function_dependencies,${literal(JSON.stringify(functions))}::jsonb);`,`insert into qualification31.relation_dependencies select * from jsonb_populate_recordset(null::qualification31.relation_dependencies,${literal(JSON.stringify(relations))}::jsonb);`];
for(const row of manifest.roots){
 if(!definitionMap.has(row.signature))throw Error('ROOT_CLOSURE_MISSING');
 lines.push(`update qualification31.rpcs set expected_signature=${literal(row.signature)},expected_definition_sha256=${literal(row.definition_sha256)},expected_owner=${literal(row.owner_name)},enabled=true where function_name=${literal(row.function_name)};`);
 lines.push(`grant execute on function ${row.signature} to qualification31_owner;`);
}
// Run exactly the runtime catalog assertion against its explicit restricted-role
// targets. Managed administrators cannot SET SESSION AUTHORIZATION to another user.
// This is catalog proof; separate authenticated LOGIN proof is still mandatory.
const assertion=base.match(/create function qualification31\.assert_privileges\(\)[\s\S]*? as \$\$([\s\S]*?)\$\$;/)?.[1];
const assertionCode=assertion?.replace(/--[^\n]*/g,'');
if(!assertionCode||/\b(session_user|current_user)\b/i.test(assertionCode))throw Error('EXPLICIT_ROLE_ASSERTION_REQUIRED');
lines.push('do $qualification31_provision_assert$'+assertion+'$qualification31_provision_assert$;','commit;');
writeFileSync('security/qualification/scoped-application-activate.sql',lines.join('\n')+'\n');
console.log(JSON.stringify({status:'PREPARED_NOT_APPLIED',rootRpcs:manifest.roots.length,functionPins:functions.length,relationPins:relations.length,hostedMutations:0}));
