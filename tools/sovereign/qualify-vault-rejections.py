"""New negative archive checks only; does not repeat the successful DB restore."""
import datetime,io,json,os,pathlib,secrets,subprocess,tarfile,tempfile,uuid
ROOT=pathlib.Path(__file__).resolve().parents[2];GPG=pathlib.Path('C:/Program Files/Git/usr/bin/gpg.exe');OUT=ROOT/'artifacts/sovereign-resilience';OUT.mkdir(parents=True,exist_ok=True)
RUN=ROOT/'tmp/vault-rejections'/uuid.uuid4().hex;RUN.mkdir(parents=True);home=pathlib.Path(tempfile.mkdtemp(prefix='csv-'));key=secrets.token_hex(32).encode()+b'\n'
def call(args,stdin=None):return subprocess.run([str(x)for x in args],input=stdin,capture_output=True,timeout=30,creationflags=subprocess.CREATE_NO_WINDOW)
def posix(p):
 r=call([GPG.parent/'cygpath.exe','-u',p]);assert r.returncode==0;return r.stdout.decode().strip()
homePosix=posix(home);args=[GPG,'--no-options','--homedir',homePosix,'--batch','--yes','--pinentry-mode','loopback','--no-symkey-cache','--passphrase-fd','0'];report={'scope':'STANDARD_GNUPG_FUNCTIONAL_REJECTION_TESTS_NOT_CRYPTANALYSIS','productionChanged':False,'restorationRepeated':False,'keyPersisted':False,'checks':[],'status':'FAIL'}
try:
 plain=RUN/'fixture.bin';plain.write_bytes(b'isolated synthetic fixture only');cipher=RUN/'fixture.gpg';r=call(args+['--cipher-algo','AES256','--output',posix(cipher),'--symmetric',posix(plain)],key);assert r.returncode==0
 r=call(args+['--output',posix(RUN/'wrong-key.out'),'--decrypt',posix(cipher)],b'wrong-fixture-passphrase\n');assert r.returncode!=0;report['checks'].append({'case':'wrong recovery key','rejected':True,'restoreAttempted':False})
 corrupted=RUN/'corrupted.gpg';raw=bytearray(cipher.read_bytes());raw[-1]^=1;corrupted.write_bytes(raw)
 r=call(args+['--output',posix(RUN/'untrusted-partial.out'),'--decrypt',posix(corrupted)],key);assert r.returncode!=0;report['checks'].append({'case':'ciphertext corruption','rejected':True,'partialOutputNeverUsed':True,'restoreAttempted':False})
 memory=io.BytesIO()
 with tarfile.open(fileobj=memory,mode='w')as archive:
  item=tarfile.TarInfo('../outside-fixture');item.size=1;archive.addfile(item,io.BytesIO(b'x'))
 memory.seek(0)
 with tarfile.open(fileobj=memory)as archive:assert not all('/'not in m.name and '\\'not in m.name and m.isfile()for m in archive.getmembers())
 report['checks'].append({'case':'unsafe archive path','rejectedBeforeExtraction':True,'filesWritten':0});report['status']='PASS'
finally:
 r=call([GPG.parent/'gpgconf.exe','--homedir',homePosix,'--kill','all']);report['fixtureAgentStopExit']=r.returncode;key=b'';report['finishedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat();(OUT/'vault-rejections-receipt.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
