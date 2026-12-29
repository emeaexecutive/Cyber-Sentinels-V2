import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import net from 'node:net';import dns from 'node:dns';import tls from 'node:tls';import udp from 'node:dgram';import cp from 'node:child_process';
test('literal-loopback fetch accepts Node normalized socket arguments',async t=>{
 const server=http.createServer((q,s)=>s.end('loopback-only'));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const response=await fetch('http://127.0.0.1:'+server.address().port);assert.equal(await response.text(),'loopback-only');
});
test('foreign destinations, DNS, TLS, UDP and subprocesses remain denied',()=>{
 assert.throws(()=>net.connect({host:'198.51.100.1',port:443}),/EGRESS_DENIED/);
 assert.throws(()=>dns.lookup('example.test',()=>{}),/DNS_DENIED/);
 assert.throws(()=>tls.connect({host:'127.0.0.1',port:443}),/TLS_DENIED/);
 assert.throws(()=>udp.createSocket('udp4'),/UDP_DENIED/);
 assert.throws(()=>cp.execFileSync('node',['--version']),/SUBPROCESS_DENIED/);
});
