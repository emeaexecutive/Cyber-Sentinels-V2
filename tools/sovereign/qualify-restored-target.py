"""Additional deny-write check on the already restored synthetic target; no restore replay."""
import json,pathlib,re,socket,subprocess,sys,datetime
ROOT=pathlib.Path(__file__).resolve().parents[2];WORKSPACE=ROOT.parents[1];BIN=WORKSPACE/'tmp/execution03-enforcement/tmp/pg-execution03/pgsql/bin'
assert len(sys.argv)==2 and re.fullmatch('[a-f0-9]{32}',sys.argv[1]);RUN=ROOT/'tmp/sovereign-vault'/sys.argv[1];DATA=RUN/'target';assert DATA.resolve().is_relative_to((ROOT/'tmp/sovereign-vault').resolve())and(DATA/'PG_VERSION').is_file()
def call(args):return subprocess.run([str(x)for x in args],capture_output=True,timeout=30,creationflags=subprocess.CREATE_NO_WINDOW)
def sql(text):return call([BIN/'psql.exe','-X','-h','127.0.0.1','-p','55602','-U','postgres','-d','postgres','-At','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-c',text])
assert call([BIN/'pg_ctl.exe','-D',DATA,'status']).returncode==3
with socket.socket()as s:s.bind(('127.0.0.1',55602))
log=(RUN/'target-additional-denial.log').open('wb');proc=subprocess.Popen([str(BIN/'postgres.exe'),'-D',str(DATA),'-h','127.0.0.1','-p','55602'],stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
report={'scope':'ALREADY_RESTORED_SYNTHETIC_TARGET_ADDITIONAL_DENIAL_CHECK','restorationRepeated':False,'productionChanged':False,'status':'FAIL'}
try:
 import time
 for _ in range(80):
  if call([BIN/'pg_isready.exe','-h','127.0.0.1','-p','55602']).returncode==0:break
  time.sleep(.25)
 before=sql('select count(*)from fixture_receipts');assert before.returncode==0
 negative=sql("set role fixture_reader;set fixture.tenant='tenant:foreign';insert into fixture_receipts values('unauthorized','tenant:foreign','should not commit','denied');")
 assert negative.returncode!=0 and b'42501' in negative.stderr
 after=sql('select count(*)from fixture_receipts');assert after.returncode==0 and before.stdout==after.stdout
 report.update(status='PASS',writeDeniedSqlstate='42501',unauthorizedRowsCommitted=0,rowsBefore=int(before.stdout),rowsAfter=int(after.stdout))
finally:
 report['stopExit']=call([BIN/'pg_ctl.exe','-D',DATA,'-m','fast','-w','stop']).returncode;proc.wait(timeout=30);log.close();report['finalTargetStatus']=call([BIN/'pg_ctl.exe','-D',DATA,'status']).returncode;report['finishedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat();assert report['stopExit']==0 and report['finalTargetStatus']==3
 (ROOT/'artifacts/sovereign-resilience/restored-target-denial-receipt.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
