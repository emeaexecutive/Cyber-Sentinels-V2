import tls from 'node:tls';
import net from 'node:net';
import dns from 'node:dns';
import dgram from 'node:dgram';
import {spawnSync} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=path.resolve('tmp/hybrid-tls/'+randomUUID());await mkdir(dir,{recursive:true});const openssl='C:/Program Files/Git/usr/bin/openssl.exe';
for(const id of ['trusted','foreign']){
 const p=spawnSync(openssl,['req','-x509','-newkey','ed25519','-noenc','-keyout',path.join(dir,id+'.key'),'-out',path.join(dir,id+'.crt'),'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],{windowsHide:true,encoding:'utf8'});assert.equal(p.status,0,p.stderr);
}
const cert=await readFile(path.join(dir,'trusted.crt')),key=await readFile(path.join(dir,'trusted.key')),foreign=await readFile(path.join(dir,'foreign.crt'));
// Transport qualification only: literal loopback, no DNS/UDP or external addresses.
const connect=net.Socket.prototype.connect;net.Socket.prototype.connect=function(...args){const o=Array.isArray(args[0])?args[0][0]:net._normalizeArgs(args)[0];if(!['127.0.0.1','::1'].includes(o?.host))throw Error('HYBRID_FIXTURE_EGRESS_DENIED');return connect.apply(this,args);};
const lookup=dns.lookup;dns.lookup=(host,...args)=>{if(!['127.0.0.1','::1'].includes(host))throw Error('HYBRID_FIXTURE_DNS_DENIED');return lookup(host,...args);};dgram.createSocket=()=>{throw Error('HYBRID_FIXTURE_UDP_DENIED');};
const group='X25519MLKEM768',report={scope:'LOCAL_TLS13_VETTED_NODE_OPENSSL_INTEROPERABILITY_NOT_HARDNESS_ANALYSIS',node:process.version,openssl:process.versions.openssl,group,productionChanged:false,newOperationalCredentials:0,fixtureCertificateSha256:createHash('sha256').update(cert).digest('hex'),independentCustodian:'NOT_ESTABLISHED_BY_TWO_LOCAL_FIXTURE_KEYS',applicationPqReceiptSignature:'NOT_RUN',checks:[],status:'FAIL'};
let server;
async function attempt(ca,groups){return await new Promise(resolve=>{const socket=tls.connect({host:'127.0.0.1',port:server.address().port,servername:'localhost',ca,rejectUnauthorized:true,minVersion:'TLSv1.3',maxVersion:'TLSv1.3',ecdhCurve:groups});let timer=setTimeout(()=>{socket.destroy();resolve({ok:false,code:'TIMEOUT'});},10000);socket.once('secureConnect',()=>{clearTimeout(timer);const result={ok:true,authorized:socket.authorized,protocol:socket.getProtocol(),ephemeralKeyInfo:socket.getEphemeralKeyInfo(),cipher:socket.getCipher().name};socket.end();resolve(result);});socket.once('error',e=>{clearTimeout(timer);resolve({ok:false,code:e.code});});});}
try{
 server=tls.createServer({key,cert,minVersion:'TLSv1.3',maxVersion:'TLSv1.3',ecdhCurve:group},socket=>socket.end('fixture'));server.on('tlsClientError',()=>{});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const valid=await attempt(cert,group);assert.equal(valid.ok,true,JSON.stringify(valid));assert.equal(valid.authorized,true);assert.equal(valid.protocol,'TLSv1.3');if(valid.ephemeralKeyInfo?.name)assert.equal(valid.ephemeralKeyInfo.name,group);report.checks.push({case:'strict hybrid group with pinned CA',...valid});
 const downgrade=await attempt(cert,'X25519');assert.equal(downgrade.ok,false);report.checks.push({case:'classical-only group downgrade rejected',...downgrade});
 const wrongRoot=await attempt(foreign,group);assert.equal(wrongRoot.ok,false);report.checks.push({case:'untrusted fixture root rejected',...wrongRoot});report.status='PASS_SCOPED_HYBRID_TLS_INTEROPERABILITY';
}catch(e){report.error=e.message;}
finally{if(server)await new Promise(r=>server.close(r));report.finishedAt=new Date().toISOString();await mkdir('artifacts/sovereign-resilience',{recursive:true});await writeFile('artifacts/sovereign-resilience/hybrid-tls-receipt.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
process.exitCode=report.status.startsWith('PASS')?0:1;
