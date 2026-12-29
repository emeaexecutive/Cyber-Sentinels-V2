"""One local real-PG commercial qualification; never connects to hosted databases."""
import datetime,hashlib,json,os,pathlib,re,shutil,socket,subprocess,sys,time
ROOT=pathlib.Path(__file__).resolve().parents[2];WORKSPACE=ROOT.parents[1]
BIN=WORKSPACE/'tmp/execution03-enforcement/tmp/pg-execution03/pgsql/bin'
DATA=ROOT/'tmp/pg-execution03/data';OUT=ROOT/'artifacts/execution27';OUT.mkdir(parents=True,exist_ok=True)
if (OUT/'qualification-receipt.json').exists():
 prior=json.loads((OUT/'qualification-receipt.json').read_bytes())
 stamp=prior['startedAt'].replace(':','').replace('+','_')
 shutil.copy2(OUT/'qualification-receipt.json',OUT/('qualification-attempt-'+stamp+'.json'))
 archive=OUT/'attempts'/stamp;archive.mkdir(parents=True,exist_ok=True)
 for name in ('qualification-receipt.json','commercial-postgres.stdout.tap','commercial-postgres.stderr.log','commercial-postgres.json','progress.json'):
  if (OUT/name).exists() and not (archive/name).exists():shutil.copy2(OUT/name,archive/name)
ENV={k:v for k,v in os.environ.items() if k.upper() in {'SYSTEMROOT','WINDIR','PATH','PATHEXT','COMSPEC','TEMP','TMP','SYSTEMDRIVE'}}
ENV.update(NODE_ENV='test',TENENTE_LOCAL_PG_PORT='55473',PGCONNECT_TIMEOUT='3',TSX_DISABLE_CACHE='1')
def command(args,timeout=60):return subprocess.run([str(x) for x in args],cwd=ROOT,env=ENV,capture_output=True,timeout=timeout,creationflags=subprocess.CREATE_NO_WINDOW)
def sql(value):
 p=command([BIN/'psql.exe','-X','-h','127.0.0.1','-p','55473','-U','postgres','-d','postgres','-At','-v','ON_ERROR_STOP=1','-c',value]);assert p.returncode==0,p.stderr.decode(errors='replace');return p.stdout.decode().replace('\r\n','\n').strip()
marker=DATA.parent/'commercial-owned-cluster.json'
if DATA.exists():assert marker.exists(),'EXISTING_CLUSTER_NOT_OWNED_NO_TAKEOVER'
else:
 DATA.parent.mkdir(parents=True,exist_ok=True)
 p=command([BIN/'initdb.exe','-D',DATA,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8']);assert p.returncode==0,p.stderr.decode(errors='replace')
 marker.write_text(json.dumps({'scope':'EXECUTION27_LOCAL_QUALIFICATION_ONLY','data':str(DATA),'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}))
assert command([BIN/'pg_ctl.exe','-D',DATA,'status']).returncode==3,'OWNED_CLUSTER_ALREADY_ACTIVE_RECONCILE'
with socket.socket() as sock:sock.bind(('127.0.0.1',55473))
result={'status':'FAIL','startedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'LOCAL_REAL_POSTGRESQL_CONTROLLED_DESTINATION_SYNTHETIC_STRIPE','hostedOrProductionChanged':False,'stripeExternalTestApi':'NOT_RUN','newApiKeys':0}
serverlog=(OUT/'postgres.log').open('ab');server=subprocess.Popen([str(BIN/'postgres.exe'),'-D',str(DATA),'-h','127.0.0.1','-p','55473'],cwd=ROOT,env=ENV,stdout=serverlog,stderr=serverlog,creationflags=subprocess.CREATE_NO_WINDOW)
try:
 for _ in range(80):
  if command([BIN/'pg_isready.exe','-h','127.0.0.1','-p','55473']).returncode==0:break
  time.sleep(.25)
 assert pathlib.Path(sql('show data_directory')).resolve()==DATA.resolve(),'WRONG_DATABASE_CLUSTER'
 assert sql('show listen_addresses')=='127.0.0.1','NONLOOPBACK_CLUSTER_REJECTED'
 before=sql('select datname from pg_database order by datname');result['databasesBefore']=before
 assert before=='postgres\ntemplate0\ntemplate1','NONDISPOSABLE_DATABASE_PRESENT:'+repr(before)
 files=[p for folder in ('lib/commercial','tools/commercial','config') for p in (ROOT/folder).rglob('*') if p.is_file()]
 files += [ROOT/'tests/commercial-postgres.test.mjs',ROOT/'supabase/proposals/20261228_commercial_outcome_billing.sql']
 result['sourceFiles']={p.relative_to(ROOT).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
 args=['node','--import','./tools/commercial/local-guard.mjs','--experimental-transform-types','--experimental-test-isolation=none','--test','tests/commercial-postgres.test.mjs']
 started=time.monotonic()
 with (OUT/'commercial-postgres.stdout.tap').open('wb') as stdout,(OUT/'commercial-postgres.stderr.log').open('wb') as stderr:
  worker=subprocess.Popen(args,cwd=ROOT,env=ENV,stdout=stdout,stderr=stderr,creationflags=subprocess.CREATE_NO_WINDOW)
  try:
   while worker.poll() is None:
    stdout.flush();stderr.flush();os.fsync(stdout.fileno());os.fsync(stderr.fileno())
    (OUT/'progress.json').write_text(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'pid':worker.pid,'elapsedSeconds':time.monotonic()-started}))
    if time.monotonic()-started>600:worker.kill();worker.wait();raise TimeoutError('COMMERCIAL_QUALIFICATION_TIMEOUT')
    time.sleep(1)
  finally:
   if worker.poll() is None:worker.kill();worker.wait()
 text=(OUT/'commercial-postgres.stdout.tap').read_text(encoding='utf-8',errors='replace')
 passed=re.search(r'^# pass (\d+)',text,re.M);failed=re.search(r'^# fail (\d+)',text,re.M)
 result.update(exitCode=worker.returncode,seconds=time.monotonic()-started,passed=int(passed[1]) if passed else 0,failed=int(failed[1]) if failed else None)
 result['databasesAfter']=sql('select datname from pg_database order by datname')
 if worker.returncode==0 and result['passed']==16 and result['failed']==0 and result['databasesAfter']==before:result['status']='PASS'
except Exception as error:result['error']=type(error).__name__+': '+str(error)
finally:
 result['stopExit']=command([BIN/'pg_ctl.exe','-D',DATA,'-m','fast','-w','stop']).returncode
 server.wait(timeout=30);serverlog.close();result['finalClusterStatus']=command([BIN/'pg_ctl.exe','-D',DATA,'status']).returncode
 if result['stopExit']!=0 or result['finalClusterStatus']!=3:result['status']='FAIL'
 result['endedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat();(OUT/'qualification-receipt.json').write_text(json.dumps(result,indent=2))
print(json.dumps({k:v for k,v in result.items() if k!='sourceFiles'}));sys.exit(0 if result['status']=='PASS' else 1)
