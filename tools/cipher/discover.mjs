// Local read-only AST discovery. Emits references only, never source text or secret values.
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const files=execFileSync('git',['ls-files','-z','--','lib','src','app','supabase'],{encoding:'utf8'}).split('\0').filter(p=>/\.(?:ts|tsx|mjs|sql)$/.test(p));
const primitives=new Set(['sign','verify','createHmac','createHash','createCipheriv','createDecipheriv','generateKeyPairSync','createPublicKey','jwtVerify','createRemoteJWKSet','SignJWT']);
const findings=[];
for(const file of files){
 if(file.endsWith('.sql'))continue;
 const source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true),bindings=new Map();
 for(const statement of source.statements){
  if(ts.isImportDeclaration(statement)&&ts.isStringLiteral(statement.moduleSpecifier)&&['node:crypto','crypto','jose'].includes(statement.moduleSpecifier.text)){
   const names=statement.importClause?.namedBindings;
   if(names&&ts.isNamedImports(names))for(const e of names.elements)bindings.set(e.name.text,e.propertyName?.text??e.name.text);
   else if(names&&ts.isNamespaceImport(names))bindings.set(names.name.text,'NAMESPACE');
  }
 }
 function visit(node){
  if(ts.isCallExpression(node)||ts.isNewExpression(node)){
   const e=node.expression;let primitive=ts.isIdentifier(e)?bindings.get(e.text):ts.isPropertyAccessExpression(e)&&ts.isIdentifier(e.expression)&&bindings.get(e.expression.text)==='NAMESPACE'?e.name.text:undefined;
   if(primitives.has(primitive)){
    const line=source.getLineAndCharacterOfPosition(node.getStart(source)).line+1;
    // Only closed algorithm literals are emitted; arbitrary argument strings may contain secrets.
    const literal=node.arguments?.[0],value=literal&&ts.isStringLiteral(literal)?literal.text:null;
    const algorithm=['sha256','sha512','aes-256-gcm','ed25519','EdDSA','RS256','ES256','ml-dsa-65'].includes(value)?value:'CONTEXT_REVIEW_REQUIRED';
    findings.push({id:createHash('sha256').update(file+':'+line+':'+primitive).digest('hex'),sourceRef:file+':'+line,primitive,algorithm,status:'CANDIDATE_REQUIRES_ENGINEER_REVIEW'});
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(source);
}
console.log(JSON.stringify({version:'cipher-discovery-v1',sourceSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),readOnly:true,executable:false,coverage:'Tracked application TS/TSX/MJS AST imports from node:crypto/crypto/jose. SQL, provider internals, wrappers, dynamic imports and external services need inventory review; this is not exhaustive.',findings},null,2));
