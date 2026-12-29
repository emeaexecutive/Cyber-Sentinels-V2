"""Synthetic independent-source-stop restoration. No hosted endpoints or real data."""
import datetime,hashlib,json,os,pathlib,re,secrets,socket,subprocess,sys,tarfile,tempfile,time,uuid
ROOT=pathlib.Path(__file__).resolve().parents[2];WORKSPACE=ROOT.parents[1]
BIN=WORKSPACE/'tmp/execution03-enforcement/tmp/pg-execution03/pgsql/bin';GPG=pathlib.Path('C:/Program Files/Git/usr/bin/gpg.exe')
RESUME=sys.argv[2] if len(sys.argv)==3 and sys.argv[1]=='--resume' else None
if RESUME:assert re.fullmatch('[a-f0-9]{32}',RESUME)
RUN=ROOT/'tmp/sovereign-vault'/(RESUME or uuid.uuid4().hex)
if RESUME:assert RUN.is_dir()
else:RUN.mkdir(parents=True,exist_ok=False)
OUT=ROOT/'artifacts/sovereign-resilience';OUT.mkdir(parents=True,exist_ok=True)
ENV={k:v for k,v in os.environ.items()if k.upper()in {'SYSTEMROOT','WINDIR','PATH','PATHEXT','COMSPEC','TEMP','TMP','SYSTEMDRIVE'}}
ENV['PGCONNECT_TIMEOUT']='3';processes={};streams=[];passphrase=secrets.token_hex(32).encode()+b'\n'
report={'schemaVersion':1,'startedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'FAIL','scope':'SYNTHETIC_GNUPG_ENCRYPTED_ARCHIVE_TWO_LOCAL_POSTGRESQL_CLUSTERS','productionConnections':0,'productionDataCaptured':False,'externalProviderCalls':0,'newApiKeys':0,'independentCustodian':'NOT_ESTABLISHED_SAME_HOST_FIXTURE','productionVaultApproved':False,'realFinancialEffects':0,'unauthorizedEffects':0,'duplicateFinancialEffects':'NOT_ESTABLISHED_BY_THIS_RESTORE_ONLY_TEST'}
def run(args,stdin=None,timeout=60):
 p=subprocess.run([str(x)for x in args],cwd=ROOT,env=ENV,input=stdin,capture_output=True,timeout=timeout,creationflags=subprocess.CREATE_NO_WINDOW)
 if p.returncode:raise RuntimeError('LOCAL_COMMAND_FAILED:'+pathlib.Path(str(args[0])).name+':'+str(p.returncode)+':'+p.stderr.decode(errors='replace')[:800])
 return p.stdout

def sql(port,text):return run([BIN/'psql.exe','-X','-h','127.0.0.1','-p',port,'-U','postgres','-d','postgres','-At','-v','ON_ERROR_STOP=1','-c',text]).decode().replace('\r\n','\n').strip()
def start(name,port,existing=False):
 data=RUN/name
 with socket.socket()as s:s.bind(('127.0.0.1',port))
 if existing:assert (data/'PG_VERSION').is_file()
 else:run([BIN/'initdb.exe','-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'])
 log=(RUN/(name+'.log')).open('wb');streams.append(log)
 processes[name]=(subprocess.Popen([str(BIN/'postgres.exe'),'-D',str(data),'-h','127.0.0.1','-p',str(port)],cwd=ROOT,env=ENV,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW),data)
 for _ in range(80):
  p=subprocess.run([str(BIN/'pg_isready.exe'),'-h','127.0.0.1','-p',str(port)],env=ENV,capture_output=True,creationflags=subprocess.CREATE_NO_WINDOW)
  if p.returncode==0:break
  time.sleep(.25)
 assert pathlib.Path(sql(port,'show data_directory')).resolve()==data.resolve()
 assert sql(port,'show listen_addresses')=='127.0.0.1'
def stop(name):
 process,data=processes.pop(name);run([BIN/'pg_ctl.exe','-D',data,'-m','fast','-w','stop']);process.wait(timeout=30)
 assert subprocess.run([str(BIN/'pg_ctl.exe'),'-D',str(data),'status'],env=ENV,capture_output=True,creationflags=subprocess.CREATE_NO_WINDOW).returncode==3
try:
 report['gpgVersion']=run([GPG,'--version']).decode().splitlines()[0];report['toolProvenance']='EXISTING_LOCAL_FIXTURE_BINARY_NOT_PRODUCTION_APPROVAL'
 report['postgresVersion']=run([BIN/'pg_restore.exe','--version']).decode().strip()
 if RESUME:
  old=OUT/'encrypted-vault-attempt1-failed.json'
  if not old.exists():old.write_bytes((OUT/'encrypted-vault-receipt.json').read_bytes())
  prior=json.loads(old.read_bytes());assert prior['sourceStoppedBeforeRestore'] and prior['status']=='FAIL'
  source=RUN/'bundle';manifest=(source/'manifest.json').read_bytes();assert hashlib.sha256(manifest).hexdigest()==prior['detachedManifestSha256'];hashes=json.loads(manifest)
  for name,d in hashes.items():assert hashlib.sha256((source/name).read_bytes()).hexdigest()==d
  start('source',55601,existing=True);sourceCount=int(sql(55601,'select count(*)from fixture_receipts'));stop('source')
  digest=hashlib.sha256(b'synthetic-recovery-evidence').hexdigest();captureEnd=datetime.datetime.fromisoformat(prior['captureEndUtc'])
  report.update(captureStartUtc=prior['captureStartUtc'],captureEndUtc=prior['captureEndUtc'],detachedManifestSha256=prior['detachedManifestSha256'],sourceStoppedBeforeRestore=True,resumedExistingCapture=True,sourcePostCaptureCount=sourceCount)
 else:
  start('source',55601);source=RUN/'bundle';source.mkdir()
  sql(55601,"create role fixture_reader nologin; create table fixture_receipts(id text primary key,tenant text not null,payload text not null,digest text not null);alter table fixture_receipts enable row level security;alter table fixture_receipts force row level security;create policy fixture_tenant_read on fixture_receipts for select to fixture_reader using(tenant=current_setting('fixture.tenant',true));grant select on fixture_receipts to fixture_reader; create table fixture_effects(operation_id text primary key,effect text not null);")
  payload='synthetic-recovery-evidence';digest=hashlib.sha256(payload.encode()).hexdigest()
  sql(55601,"insert into fixture_receipts values('receipt:1','tenant:a','"+payload+"','"+digest+"');insert into fixture_effects values('business-operation:1','one synthetic committed effect');")
  captureStart=datetime.datetime.now(datetime.timezone.utc);run([BIN/'pg_dump.exe','-h','127.0.0.1','-p','55601','-U','postgres','-d','postgres','-Fc','-f',source/'database.dump'])
  captureEnd=datetime.datetime.now(datetime.timezone.utc);report['captureStartUtc']=captureStart.isoformat();report['captureEndUtc']=captureEnd.isoformat()
  (source/'roles.sql').write_text('CREATE ROLE fixture_reader NOLOGIN;\n')
  (source/'configuration-manifest.json').write_text(json.dumps({'scope':'SYNTHETIC_ONLY','externalIntegrations':'DISABLED','valuesExported':False,'components':['database','schemas','RLS','roles','source','storage-object','trust-evidence']}))
  (source/'storage-object.bin').write_bytes(b'synthetic-private-object-payload');(source/'trust-evidence.json').write_text(json.dumps({'id':'receipt:1','digest':digest,'note':'Synthetic integrity fixture, not Production receipt or historical signature proof'}))
  (source/'source-connectivity.ts').write_bytes((ROOT/'lib/swarm/sovereign-connectivity.ts').read_bytes())
  hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest()for p in source.iterdir()};manifest=json.dumps(hashes,sort_keys=True).encode();(source/'manifest.json').write_bytes(manifest);report['detachedManifestSha256']=hashlib.sha256(manifest).hexdigest()
  sql(55601,"insert into fixture_receipts values('post-capture:1','tenant:a','after capture','not-in-backup');")
  sourceCount=int(sql(55601,'select count(*)from fixture_receipts'));stop('source');report['sourceStoppedBeforeRestore']=True
 raw=RUN/'fixture.tar'
 with tarfile.open(raw,'w')as archive:
  for p in source.iterdir():archive.add(p,arcname=p.name)
 home=pathlib.Path(tempfile.mkdtemp(prefix='csv-'));encrypted=RUN/('fixture-'+uuid.uuid4().hex[:8]+'.tar.gpg')
 cyg=GPG.parent/'cygpath.exe'
 def posix(path):return run([cyg,'-u',path]).decode().strip()
 homePosix=posix(home)
 args=[GPG,'--no-options','--homedir',homePosix,'--batch','--yes','--pinentry-mode','loopback','--no-symkey-cache','--passphrase-fd','0']
 run(args+['--cipher-algo','AES256','--output',posix(encrypted),'--symmetric',posix(raw)],stdin=passphrase)
 report['encryptedArchiveSha256']=hashlib.sha256(encrypted.read_bytes()).hexdigest();report['encryptionFormat']='GnuPG OpenPGP symmetric AES256; standard tool, no custom cipher';report['recoveryKeyCustody']='EPHEMERAL_ORCHESTRATOR_MEMORY_NOT_ARCHIVED_NOT_INDEPENDENT_OPERATOR_CUSTODY'
 recoveryStart=time.perf_counter();decrypted=RUN/('recovered-'+uuid.uuid4().hex[:8]+'.tar');run(args+['--output',posix(decrypted),'--decrypt',posix(encrypted)],stdin=passphrase)
 restored=RUN/('restored-'+uuid.uuid4().hex[:8]);restored.mkdir()
 with tarfile.open(decrypted)as archive:
  assert all('/'not in m.name and '\\'not in m.name and m.isfile()for m in archive.getmembers());archive.extractall(restored,filter='data')
 assert (restored/'manifest.json').read_bytes()==manifest
 for name,d in hashes.items():assert hashlib.sha256((restored/name).read_bytes()).hexdigest()==d
 start('target',55602);run([BIN/'psql.exe','-X','-h','127.0.0.1','-p','55602','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-f',restored/'roles.sql'])
 run([BIN/'pg_restore.exe','-h','127.0.0.1','-p','55602','-U','postgres','-d','postgres','--exit-on-error',restored/'database.dump'])
 restoredCount=int(sql(55602,'select count(*)from fixture_receipts'));assert restoredCount==1
 assert sql(55602,"select digest from fixture_receipts where id='receipt:1'")==digest
 assert sql(55602,"set role fixture_reader;set fixture.tenant='tenant:foreign';select count(*)from fixture_receipts;").splitlines()[-1]=='0'
 assert sql(55602,"set role fixture_reader;set fixture.tenant='tenant:a';select count(*)from fixture_receipts;").splitlines()[-1]=='1'
 assert sql(55602,'select count(*)from fixture_effects')=='1'
 report.update(status='PASS_SCOPED_SYNTHETIC_ENCRYPTED_RESTORE',recoveryTimeMs=(time.perf_counter()-recoveryStart)*1000,recoveryPointAgeMs=(datetime.datetime.now(datetime.timezone.utc)-captureEnd).total_seconds()*1000,postCaptureRowsLost=sourceCount-restoredCount,evidenceFilesVerified=len(hashes),tenantRlsForeignRows=0,sourceControlPlaneCallsDuringRestore=0,allExternalIntegrations='ABSENT_FROM_SYNTHETIC_PROFILE_NOT_PRODUCTION_CONTAINMENT_PROOF',functionalChecks=['database data','schema/RLS and role recovery','foreign tenant denial','storage bytes','source bytes','configuration manifest','evidence digest','one preexisting synthetic effect retained'])
except Exception as error:report['error']=str(error)
finally:
 for name in list(processes):
  try:stop(name)
  except Exception as error:report['cleanupError']=str(error);report['status']='FAIL'
 for stream in streams:stream.close()
 if 'homePosix' in globals():
  try:run([GPG.parent/'gpgconf.exe','--homedir',homePosix,'--kill','all']);report['fixtureGpgAgentStopped']=True
  except Exception as error:report['gpgCleanupError']=str(error)
 report['allOwnedTargetsStopped']=not processes;report['finishedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat();passphrase=b''
 (OUT/'encrypted-vault-receipt.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps(report))
sys.exit(0 if report['status'].startswith('PASS')else 1)
