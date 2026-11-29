import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {authorityReceiptSigningKey} from '../lib/trust-receipts/authority-signature-key.ts';
import {signAuthorityReceipt,verifyAuthorityReceipt} from '../lib/trust-receipts/authority-signature.ts';
const tenant='12345678-1234-4234-8234-123456789012';
const keys=generateKeyPairSync('ed25519');
const pem=keys.privateKey.export({type:'pkcs8',format:'pem'});
const env={QUALIFICATION_SCOPED_APPLICATION:'true',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk',CYBER_SENTINELS_ENVIRONMENT:'staging',CONTROL_PLANE_STAGING_QUALIFICATION:'true',CYBER_SENTINELS_PUBLIC_ORIGIN:'https://cyber-sentinels-pr58-acceptance.vercel.app',NEXT_PUBLIC_SUPABASE_URL:'https://agpyhygpfmppjkxwcpac.supabase.co',QUALIFICATION_TENANT_ID:tenant,QUALIFICATION_OWNER_ID:'22345678-1234-4234-8234-123456789012',QUALIFICATION_RUN_ID:'qualification:actual-run-01',QUALIFICATION_APPLICATION_DATABASE_URL:'postgresql://qualification31_login:synthetic@db.agpyhygpfmppjkxwcpac.supabase.co/postgres',AUTHORITY_RECEIPT_KEY_ID:'qualification:receipt:test',QUALIFICATION_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:pem};
const receipt={transaction_id:'transaction:one',decision:'ALLOW',action:{target:'synthetic:destination'},outcome:'NOT_OBSERVED'};
const verifier={tenantId:tenant,receiptId:'transaction:one',trustedKeys:new Map([[env.AUTHORITY_RECEIPT_KEY_ID,keys.publicKey]])};
test('actual server attachment signs qualification receipt with existing independently pinned Ed25519 verifier',async()=>{
 const source=ts.transpileModule(readFileSync('lib/trust-receipts/authority-signature-server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};const dependencies={'server-only':{},'./authority-signature':{signAuthorityReceipt},'./authority-signature-key':{authorityReceiptSigningKey:tenantId=>authorityReceiptSigningKey(tenantId,env,async()=>assert.fail('no secret file write/read for env custody'))}};
 new Function('require','module','exports',source)(name=>{assert.ok(name in dependencies);return dependencies[name];},mod,mod.exports);
 const signed=await mod.exports.attachAuthorityReceiptSignature(receipt,tenant,'transaction:one');
 assert.equal(signed.cryptographic_verification.status,'SIGNED');
 const {cryptographic_verification,...payload}=signed;
 assert.equal(verifyAuthorityReceipt(payload,cryptographic_verification.proof,verifier),true);
 assert.equal(verifyAuthorityReceipt({...payload,decision:'DENY'},cryptographic_verification.proof,verifier),false);
 assert.equal(verifyAuthorityReceipt(payload,cryptographic_verification.proof,{...verifier,tenantId:'foreign:tenant'}),false);
 assert.equal(verifyAuthorityReceipt(payload,{...cryptographic_verification.proof,keyId:'untrusted'},verifier),false);
 assert.equal(JSON.stringify(signed).includes('PRIVATE KEY'),false);
});
test('qualification key rejects Production, foreign tenant, broad credential and incomplete/ambiguous configurations without mount fallback',async()=>{
 let reads=0;const reader=async()=>{reads++;throw Error('must not read mount');};
 for(const change of [{VERCEL_ENV:'production'},{VERCEL_PROJECT_ID:'other'},{QUALIFICATION_SCOPED_APPLICATION:'false'},{SUPABASE_SERVICE_ROLE_KEY:'forbidden'},{AUTHORITY_RECEIPT_KEY_ID:''},{AUTHORITY_RECEIPT_PRIVATE_KEY_FILE:'/secret/mount'},{QUALIFICATION_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:''},{QUALIFICATION_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:'x'.repeat(8193)},{QUALIFICATION_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:'invalid'}])await assert.rejects(authorityReceiptSigningKey(tenant,{...env,...change},reader));
 await assert.rejects(authorityReceiptSigningKey('foreign:tenant',env,reader));assert.equal(reads,0);
});
test('existing Production secret mount and explicit unconfigured behavior remain unchanged',async()=>{
 assert.equal(await authorityReceiptSigningKey(tenant,{}),null);
 await assert.rejects(authorityReceiptSigningKey(tenant,{AUTHORITY_RECEIPT_KEY_ID:'only-id'}),/incomplete/);
 const key=await authorityReceiptSigningKey(tenant,{VERCEL_ENV:'production',AUTHORITY_RECEIPT_PRIVATE_KEY_FILE:'/operator/mount/key.pem',AUTHORITY_RECEIPT_KEY_ID:env.AUTHORITY_RECEIPT_KEY_ID},async(path,encoding)=>{assert.equal(path,'/operator/mount/key.pem');assert.equal(encoding,'utf8');return pem;});
 assert.equal(verifyAuthorityReceipt(receipt,signAuthorityReceipt(receipt,{tenantId:tenant,receiptId:'transaction:one',...key}),verifier),true);
});
test('explicit Production operator server env signs with the same Ed25519 trust anchor, while public/client keys are ignored',async()=>{
 const operator={VERCEL_ENV:'production',AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:pem,AUTHORITY_RECEIPT_KEY_ID:env.AUTHORITY_RECEIPT_KEY_ID};
 const key=await authorityReceiptSigningKey(tenant,operator,async()=>assert.fail('env signer must not persist/read a key file'));
 assert.equal(verifyAuthorityReceipt(receipt,signAuthorityReceipt(receipt,{tenantId:tenant,receiptId:'transaction:one',...key}),verifier),true);
 assert.equal(await authorityReceiptSigningKey(tenant,{VERCEL_ENV:'production',NEXT_PUBLIC_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:pem,privateKey:pem,keyId:'client:key'}),null);
 const publicPem=keys.publicKey.export({type:'spki',format:'pem'});
 for(const change of [{AUTHORITY_RECEIPT_PRIVATE_KEY_FILE:'/mount/key'},{QUALIFICATION_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:pem},{AUTHORITY_RECEIPT_KEY_ID:''},{AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:publicPem},{AUTHORITY_RECEIPT_PRIVATE_KEY_PEM:'malformed'}])await assert.rejects(authorityReceiptSigningKey(tenant,{...operator,...change}));
});
