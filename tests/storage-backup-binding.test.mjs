import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {storageReadCredential} from '../tools/release/storage-backup-credentials.mjs';
const project='agpyhygpfmppjkxwcpac';
test('both credential sources reject unrelated Storage destinations before any credential is loaded',()=>{
  const missing=path.join(os.tmpdir(),'nonexistent-storage-credential-'+crypto.randomUUID());
  for(const url of ['https://unrelated.example/storage/v1',`https://${project}.supabase.co:444/storage/v1`,`http://${project}.supabase.co/storage/v1`,`https://user:password@${project}.supabase.co/storage/v1`,`https://${project}.supabase.co/storage/v1?other=1`,`https://${project}.supabase.co/storage/v1#other`,`https://${project}.supabase.co/storage/v1/other`,'not-a-url']){
    for(const source of [{credentialFile:missing},{useExistingCliSession:true}])assert.throws(()=>storageReadCredential({...source,url},project),/Storage endpoint/);
  }
});
test('file credentials are loaded only for the pinned project Storage API',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cs-storage-binding-'));
  const file=path.join(directory,'synthetic-credential');fs.writeFileSync(file,'synthetic-file-credential\n');
  try{
    for(const host of [`${project}.supabase.co`,`${project}.storage.supabase.co`])for(const suffix of ['', '/'])assert.equal(storageReadCredential({credentialFile:file,url:`https://${host}/storage/v1${suffix}`},project),'synthetic-file-credential');
    assert.throws(()=>storageReadCredential({credentialFile:file,url:`https://${project}.supabase.co/storage/v1`},'invalid'),/project reference/);
  }finally{fs.unlinkSync(file);fs.rmdirSync(directory);}
});
