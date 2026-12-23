import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {PUBLIC_API_SCOPES} from '../lib/public-api/v1/contracts.ts';
test('key form exposes every existing canonical API scope without expanding its runtime preset',()=>{
 const source=ts.createSourceFile('keys.tsx',readFileSync('app/developers/api-keys/api-key-manager.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const declarations=source.statements.filter(ts.isVariableStatement).flatMap(s=>s.declarationList.declarations);
 const all=declarations.find(d=>d.name.getText(source)==='allScopes').initializer.elements.map(e=>e.text);
 assert.deepEqual([...all].sort(),[...PUBLIC_API_SCOPES].sort());
 const presets=declarations.find(d=>d.name.getText(source)==='presets').initializer.expression;
 const runtime=presets.properties.find(p=>p.name.getText(source)==='AGENT_RUNTIME').initializer.elements.map(e=>e.text);
 for(const scope of ['incidents:read','incidents:write','evidence:export'])assert.equal(runtime.includes(scope),false);
});
