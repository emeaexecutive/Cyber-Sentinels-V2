// Builds reviewable SQL from actual read-only Staging catalog captures; no network or apply.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const directory='artifacts/security-repair/';
const read=name=>{const value=JSON.parse(readFileSync(directory+name,'utf8'));if(value.project!=='agpyhygpfmppjkxwcpac')throw Error('WRONG_CATALOG_PROJECT');return value;};
const roots=read('scoped-rpc-catalog.json');
const closure=read('scoped-rpc-function-closure.json');
const tables=read('scoped-relation-trigger-catalog.json');
const recursive=read('scoped-trigger-recursive-function-catalog.json');
const additional=read('scoped-trigger-additional-relations.json');
const native=read('scoped-post-native-migration-catalog.json');
const definitionMap=new Map();
for(const value of [...closure.rows,...tables.triggerFunctions,...recursive.rows,...additional.triggerFunctions,...native.functions]){
 if(!/^(public|private|auth)\.[a-z][a-z0-9_]*\([a-z0-9_ ,\[\]]*\)$/.test(value.signature)||!/^\w+$/.test(value.owner)||createHash('sha256').update(value.definition).digest('hex')!==value.definition_sha256)throw Error('INVALID_FUNCTION_PIN');
 const previous=definitionMap.get(value.signature);if(previous&&previous.definition_sha256!==value.definition_sha256)throw Error('INCONSISTENT_CATALOG_CAPTURE');
 definitionMap.set(value.signature,{signature:value.signature,definition_sha256:value.definition_sha256,owner_name:value.owner});
}
const base=readFileSync('security/qualification/scoped-application.sql','utf8');
const forced=new Set([...base.matchAll(/\('([a-z_0-9]+)','[a-z_0-9]+','(?:tenant|owner)',(?:true|false)\)/g)].map(match=>match[1]));
const clean=value=>typeof value==='string'?value.replaceAll('public.',''):value;
const triggerMap=new Map([...tables.triggers,...additional.triggers,...native.triggers].map(trigger=>[trigger.relation+':'+trigger.name,trigger]));
const relationMap=new Map([...tables.relations,...additional.relations].map(relation=>[relation.name,relation]));
const relations=[...relationMap.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(relation=>({relation_name:relation.name,expected_state:{
 name:relation.name,owner:relation.owner,kind:relation.kind,rls:forced.has(relation.name)&&['r','p'].includes(relation.kind)?true:relation.rls,forceRls:forced.has(relation.name)&&['r','p'].includes(relation.kind)?true:relation.forceRls,options:relation.options??null,
 columns:relation.columns.map(column=>({name:column.name,type:column.type,notNull:column.notNull,default:clean(column.default)})),
 policies:relation.policies?.length?relation.policies.map(policy=>({...policy,roles:[...policy.roles].sort(),using:clean(policy.using),check:clean(policy.check)})).sort((a,b)=>a.name.localeCompare(b.name)):null,
 triggers:[...triggerMap.values()].filter(trigger=>trigger.relation===relation.name).map(trigger=>({name:trigger.name,enabled:trigger.enabled,definition:clean(trigger.definition)})).sort((a,b)=>a.name.localeCompare(b.name)),
}}));
for(const relation of relations)if(!relation.expected_state.triggers.length)relation.expected_state.triggers=null;
const functions=[...definitionMap.values()].sort((a,b)=>a.signature.localeCompare(b.signature));
const manifest={status:'PREPARED_NOT_APPLIED_REQUIRES_INDEPENDENT_REVIEW',project:roots.project,roots:roots.rows.map(row=>({function_name:row.function_name,signature:row.signature,definition_sha256:row.definition_sha256,owner_name:row.owner})),functionDependencies:functions,relationDependencies:relations};
writeFileSync('security/qualification/scoped-application-pins.json',JSON.stringify(manifest,null,2)+'\n');
const literal=value=>"'"+value.replaceAll("'","''")+"'";
const lines=['-- Exact Staging catalog pins. REVIEW before applying after scoped-application.sql.','-- No credentials, synthetic result objects, Auth-admin grant or Production operation.','begin;',`insert into qualification31.function_dependencies select * from jsonb_populate_recordset(null::qualification31.function_dependencies,${literal(JSON.stringify(functions))}::jsonb);`,`insert into qualification31.relation_dependencies select * from jsonb_populate_recordset(null::qualification31.relation_dependencies,${literal(JSON.stringify(relations))}::jsonb);`];
for(const row of manifest.roots){
 if(!definitionMap.has(row.signature))throw Error('ROOT_CLOSURE_MISSING');
 lines.push(`update qualification31.rpcs set expected_signature=${literal(row.signature)},expected_definition_sha256=${literal(row.definition_sha256)},expected_owner=${literal(row.owner_name)},enabled=true where function_name=${literal(row.function_name)};`);
 lines.push(`grant execute on function ${row.signature} to qualification31_owner;`);
}
// This checks dependencies and effective login privileges before credential handoff.
lines.push('grant execute on function qualification31.assert_privileges() to qualification31_login;','set local session authorization qualification31_login;','select qualification31.assert_privileges();','reset session authorization;','revoke execute on function qualification31.assert_privileges() from qualification31_login;','commit;');
// The temporary assertion grant must itself be permitted only during the transaction.
writeFileSync('security/qualification/scoped-application-activate.sql',lines.join('\n')+'\n');
console.log(JSON.stringify({status:'PREPARED_NOT_APPLIED',rootRpcs:manifest.roots.length,functionPins:functions.length,relationPins:relations.length,hostedMutations:0}));
