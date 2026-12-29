/* Qualification-process guard only; no OS/network configuration changes. */
import net from 'node:net';import dns from 'node:dns';import tls from 'node:tls';import cp from 'node:child_process';import udp from 'node:dgram';import {syncBuiltinESMExports} from 'node:module';
const allowed=h=>h==='127.0.0.1'||h==='::1';
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){const o=Array.isArray(args[0])?args[0][0]:net._normalizeArgs(args)[0];if(!o||!allowed(o.host))throw Error('COMMERCIAL_TEST_EGRESS_DENIED');return connect.apply(this,args);};
const lookup=dns.lookup;dns.lookup=function(host,...args){if(!allowed(host))throw Error('COMMERCIAL_TEST_DNS_DENIED');return lookup.call(this,host,...args);};
for(const name of ['resolve','resolve4','resolve6','resolveAny','reverse'])dns[name]=()=>{throw Error('COMMERCIAL_TEST_DNS_DENIED');};
tls.connect=()=>{throw Error('COMMERCIAL_TEST_TLS_DENIED');};
udp.createSocket=()=>{throw Error('COMMERCIAL_TEST_UDP_DENIED');};
for(const name of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'])cp[name]=()=>{throw Error('COMMERCIAL_TEST_SUBPROCESS_DENIED');};
syncBuiltinESMExports();
