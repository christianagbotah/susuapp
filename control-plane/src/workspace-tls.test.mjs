import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {verifyWorkspaceTls} from './workspace-tls.mjs';
const row={workspaceId:'00000000-0000-4000-8000-000000000001',slug:'sample-one',hosting:'managed',releaseSha:'a'.repeat(40),webPort:21001,apiPort:21002};
test('real TLS handshake verifies exact tenant SAN, matching private key, lifetime and trusted issuer',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'isu-tls-material-'));
 const path=n=>join(dir,n);
 const run=args=>execFileSync('openssl',args,{stdio:'ignore'});
 const read=n=>readFileSync(path(n),'utf8');
 function make(name,san,days){
  run(['req','-new','-newkey','rsa:2048','-nodes','-subj','/CN='+san,'-addext','subjectAltName=DNS:'+san,'-keyout',path(name+'.key'),'-out',path(name+'.csr')]);
  run(['x509','-req','-in',path(name+'.csr'),'-CA',path('ca.pem'),'-CAkey',path('ca.key'),'-CAcreateserial','-days',String(days),'-copy_extensions','copy','-out',path(name+'.pem')]);
 }
 try{
  run(['req','-x509','-newkey','rsa:2048','-nodes','-days','40','-subj','/CN=Disposable fixture root','-addext','basicConstraints=critical,CA:TRUE','-keyout',path('ca.key'),'-out',path('ca.pem')]);
  make('good','sample-one-isusu.lightworldtech.com',30);make('wild','*.lightworldtech.com',30);make('short','sample-one-isusu.lightworldtech.com',1);
  const input={row,fullchain:read('good.pem'),privateKey:read('good.key'),trustRoots:read('ca.pem')};
  const result=await verifyWorkspaceTls(input);assert.equal(result.state,'verified_material');assert.equal(result.hostname,'sample-one-isusu.lightworldtech.com');assert.equal(result.activation,'disabled');assert.equal(result.authority,'not_installation_approval');assert.match(result.certificateSha256,/^[a-f0-9]{64}$/);
  await assert.rejects(verifyWorkspaceTls({...input,row:{...row,slug:'sample-two'}}));
  await assert.rejects(verifyWorkspaceTls({...input,privateKey:read('wild.key')}));
  await assert.rejects(verifyWorkspaceTls({...input,fullchain:read('wild.pem'),privateKey:read('wild.key')}));
  await assert.rejects(verifyWorkspaceTls({...input,fullchain:read('short.pem'),privateKey:read('short.key')}));
  await assert.rejects(verifyWorkspaceTls({...input,trustRoots:read('wild.pem')}));
  await assert.rejects(verifyWorkspaceTls({...input,fullchain:input.fullchain+'junk'}));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
