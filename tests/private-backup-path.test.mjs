import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {privateBackupDirectory} from '../tools/release/private-backup-path.mjs';

test('private backup resolves parent junctions before credentials or output creation',()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'cs-private-backup-'));
 const alias=path.join(base,'external-parent'),config=path.join(base,'config.json');
 const destination='blocked-private-export-'+crypto.randomUUID();
 try{
  fs.symlinkSync(process.cwd(),alias,process.platform==='win32'?'junction':'dir');
  assert.throws(()=>privateBackupDirectory(process.cwd(),path.join(alias,destination)),/outside Git/);
  fs.writeFileSync(config,JSON.stringify({directory:path.join(alias,destination),inventoryFile:path.join(base,'missing-inventory'),credentialFile:path.join(base,'missing-credential')}));
  const result=spawnSync(process.execPath,['tools/release/backup-storage-current.mjs',config],{encoding:'utf8',windowsHide:true,timeout:10000});
  assert.equal(result.status,2);
  assert.equal(JSON.parse(result.stderr.trim()).error,'Storage backup must be outside Git');
  assert.equal(fs.existsSync(path.join(process.cwd(),destination)),false);
 }finally{if(fs.existsSync(config))fs.unlinkSync(config);if(fs.existsSync(alias))fs.unlinkSync(alias);fs.rmdirSync(base);}
});

test('a new external export uses its real parent and never overwrites an existing directory',()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'cs-private-outside-'));
 try{
  assert.equal(privateBackupDirectory(process.cwd(),path.join(base,'new-export')),path.join(fs.realpathSync(base),'new-export'));
  assert.equal(fs.existsSync(path.join(base,'new-export')),false);
  assert.throws(()=>privateBackupDirectory(process.cwd(),base),/new private directory/);
 }finally{fs.rmdirSync(base);}
});
