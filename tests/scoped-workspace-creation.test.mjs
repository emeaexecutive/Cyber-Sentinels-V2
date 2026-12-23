import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const source=ts.createSourceFile("workspace.tsx",readFileSync("app/workspace/page.tsx","utf8"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const declaration=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="createWorkspace");
const code=ts.transpileModule(declaration.getText(source)+";createWorkspace",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",ordinary="33333333-3333-4333-8333-333333333333";
function harness(binding,user={id:owner}){
 const writes=[];
 const create=vm.runInNewContext(code,{process:{env:{}},crypto:{randomUUID:()=>ordinary},String,Date,
  slugifyWorkspaceName:()=>"synthetic-workspace",scopedApplicationBinding:()=>binding,
  redirect:path=>{throw Error("REDIRECT:"+path);},
  createClient:async()=>({auth:{getUser:async()=>({data:{user}})},from:relation=>({insert:async row=>{writes.push({relation,row});return {error:null};}})})});
 return {writes,run:()=>{const form=new FormData();form.set("name","Synthetic acceptance");form.set("description","Isolated fixture");return create(form);}};
}
test("authenticated qualification customer creates only the reserved tenant through its normal client",async()=>{
 const h=harness({owner,tenant});await assert.rejects(h.run(),new RegExp("REDIRECT:/workspace/"+tenant));assert.equal(h.writes.length,1);assert.equal(h.writes[0].relation,"trust_workspaces");assert.equal(h.writes[0].row.id,tenant);assert.equal(h.writes[0].row.created_by,owner);
});
test("a different account and an anonymous browser cannot provision the bound customer tenant",async()=>{
 for(const user of [{id:ordinary},null]){const h=harness({owner,tenant},user);await assert.rejects(h.run(),/REDIRECT:/);assert.equal(h.writes.length,0);}
});
test("ordinary deployments retain their existing random workspace ID behavior",async()=>{
 const h=harness(null);await assert.rejects(h.run(),new RegExp("REDIRECT:/workspace/"+ordinary));assert.equal(h.writes[0].row.id,ordinary);assert.equal(h.writes[0].row.created_by,owner);
});
