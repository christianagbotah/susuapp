import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,chmodSync,symlinkSync,unlinkSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
const root=mkdtempSync('/tmp/isusu-commission-cli-');
const cli=fileURLToPath(new URL('../admin/workspace-commissioning-cli.mjs',import.meta.url));
const path=n=>join(root,n);
const run=args=>execFileSync('openssl',args,{stdio:'ignore'});
const call=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:10000});
const allocation={workspaceId:'00000000-0000-4000-8000-000000000001',slug:'sample-one',hosting:'managed',releaseSha:'a'.repeat(40),webPort:21001,apiPort:21002};
const request={allocation,listenAddress:'127.0.0.1',purpose:'synthetic_preview_commissioning'};
function saveRequest(value){writeFileSync(path('allocation.json'),JSON.stringify(value),{mode:0o600});}
function reject(result){assert.equal(result.status,1);assert.equal(result.stdout,'');assert.match(result.stderr,/candidate rejected/);assert.doesNotMatch(result.stderr,/BEGIN PRIVATE KEY|BEGIN CERTIFICATE|fixture-secret-marker/);}
try{
 run(['req','-x509','-newkey','rsa:2048','-nodes','-days','40','-subj','/CN=Fixture CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',path('ca.key'),'-out',path('trust-roots.pem')]);
 run(['req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=sample-one-isusu.lightworldtech.com','-addext','subjectAltName=DNS:sample-one-isusu.lightworldtech.com','-keyout',path('privkey.pem'),'-out',path('leaf.csr')]);
 run(['x509','-req','-in',path('leaf.csr'),'-CA',path('trust-roots.pem'),'-CAkey',path('ca.key'),'-CAcreateserial','-days','30','-copy_extensions','copy','-out',path('fullchain.pem')]);
 for(const n of ['trust-roots.pem','privkey.pem','fullchain.pem'])chmodSync(path(n),0o600);
 saveRequest(request);
 const prepared=call('prepare',root);
 assert.equal(prepared.status,0,prepared.stderr);
 const receipt=JSON.parse(prepared.stdout);
 assert.equal(receipt.state,'canonical_bundle_verified');assert.equal(receipt.filesVerified,5);assert.equal(receipt.activation,'disabled');
 assert.doesNotMatch(prepared.stdout,/BEGIN PRIVATE KEY|BEGIN CERTIFICATE/);
 const verified=call('verify',root,receipt.directory);
 assert.equal(verified.status,0,verified.stderr);assert.equal(JSON.parse(verified.stdout).manifestSha256,receipt.manifestSha256);
 saveRequest({...request,secret:'fixture-secret-marker'});reject(call('prepare',root));saveRequest(request);
 chmodSync(path('privkey.pem'),0o644);reject(call('prepare',root));chmodSync(path('privkey.pem'),0o600);
 saveRequest({...request,purpose:'commercial'});reject(call('prepare',root));saveRequest(request);
 const key=readFileSync(path('privkey.pem'));unlinkSync(path('privkey.pem'));symlinkSync(path('ca.key'),path('privkey.pem'));reject(call('prepare',root));unlinkSync(path('privkey.pem'));writeFileSync(path('privkey.pem'),key,{mode:0o600});
 reject(call('verify',root,'/tmp'));
 const unit=join(receipt.directory,'isusupro-sample_one-api.service');writeFileSync(unit,'tampered');reject(call('verify',root,receipt.directory));
 console.log('PASS private commissioning CLI, real TLS, exact manifest verification, permission and symlink denial, tampered bundle rejection and secret-free output');
}finally{rmSync(root,{recursive:true,force:true});}
