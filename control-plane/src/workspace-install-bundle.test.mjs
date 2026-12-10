import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,lstatSync,rmSync,chmodSync,symlinkSync,writeFileSync,unlinkSync,linkSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {writeWorkspaceInstallBundle,verifyWorkspaceInstallBundle} from './workspace-install-bundle.mjs';
const row={workspaceId:'00000000-0000-4000-8000-000000000001',slug:'sample-one',hosting:'managed',releaseSha:'a'.repeat(40),webPort:21001,apiPort:21002};
test('materializes private exact-release unit and nginx candidates with verified TLS evidence and checksums',async()=>{
 const dir=mkdtempSync('/tmp/isusu-install-bundle-'),p=n=>join(dir,n),run=args=>execFileSync('openssl',args,{stdio:'ignore'}),read=n=>readFileSync(p(n),'utf8');
 try{
  run(['req','-x509','-newkey','rsa:2048','-nodes','-days','40','-subj','/CN=Fixture CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',p('ca.key'),'-out',p('ca.pem')]);
  run(['req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=sample-one-isusu.lightworldtech.com','-addext','subjectAltName=DNS:sample-one-isusu.lightworldtech.com','-keyout',p('leaf.key'),'-out',p('leaf.csr')]);
  run(['x509','-req','-in',p('leaf.csr'),'-CA',p('ca.pem'),'-CAkey',p('ca.key'),'-CAcreateserial','-days','30','-copy_extensions','copy','-out',p('leaf.pem')]);
  const input={row,listenAddress:'127.0.0.1',outputRoot:dir,fullchain:read('leaf.pem'),privateKey:read('leaf.key'),trustRoots:read('ca.pem')};
  const bundle=await writeWorkspaceInstallBundle(input);
  assert.equal(bundle.installation,'not_authorized');assert.equal(bundle.activation,'disabled');assert.equal(lstatSync(bundle.directory).mode&0o777,0o700);
  assert.deepEqual(readdirSync(bundle.directory).sort(),['SHA256SUMS.txt','isusupro-sample_one-api.service','isusupro-sample_one-web.service','isusupro-sample_one.conf','manifest.json']);
  const readBundle=n=>readFileSync(join(bundle.directory,n),'utf8');
  const manifest=JSON.parse(readBundle('manifest.json'));assert.equal(manifest.releaseSha,row.releaseSha);assert.equal(manifest.hostname,'sample-one-isusu.lightworldtech.com');assert.equal(manifest.activation,'disabled');
  for(const line of readBundle('SHA256SUMS.txt').trim().split('\n')){
   const [hash,name]=line.split('  ');const contents=readBundle(name);assert.equal(createHash('sha256').update(contents).digest('hex'),hash);assert.doesNotMatch(contents,/-----BEGIN |DATABASE_URL=|JWT_SECRET=/);assert.equal(lstatSync(join(bundle.directory,name)).mode&0o777,0o600);
  }
  await assert.rejects(writeWorkspaceInstallBundle({...input,row:{...row,slug:'sample-two'}}));
  await assert.rejects(writeWorkspaceInstallBundle({...input,listenAddress:'127.0.0.1;evil'}));
  const alias=p('alias');symlinkSync(dir,alias);await assert.rejects(writeWorkspaceInstallBundle({...input,outputRoot:alias}));
  chmodSync(dir,0o755);await assert.rejects(writeWorkspaceInstallBundle(input));chmodSync(dir,0o700);
  const again=await writeWorkspaceInstallBundle(input);assert.notEqual(again.directory,bundle.directory);
  const verifyInput={...input,directory:bundle.directory};
  const receipt=await verifyWorkspaceInstallBundle(verifyInput);
  assert.equal(receipt.state,'canonical_bundle_verified');assert.equal(receipt.filesVerified,5);assert.equal(receipt.activation,'disabled');assert.equal(receipt.installation,'not_authorized');
  await assert.rejects(verifyWorkspaceInstallBundle({...verifyInput,row:{...row,releaseSha:'b'.repeat(40)}}));
  const api=join(bundle.directory,'isusupro-sample_one-api.service'),original=readFileSync(api,'utf8'),sum=join(bundle.directory,'SHA256SUMS.txt'),originalSum=readFileSync(sum,'utf8');
  const altered=original.replace('NoNewPrivileges=yes','NoNewPrivileges=no');
  assert.notEqual(altered,original);writeFileSync(api,altered);
  writeFileSync(sum,originalSum.replace(createHash('sha256').update(original).digest('hex'),createHash('sha256').update(altered).digest('hex')));
  await assert.rejects(verifyWorkspaceInstallBundle(verifyInput));
  writeFileSync(api,original);writeFileSync(sum,originalSum);
  chmodSync(api,0o644);await assert.rejects(verifyWorkspaceInstallBundle(verifyInput));chmodSync(api,0o600);
  const extra=join(bundle.directory,'extra');writeFileSync(extra,'unexpected',{mode:0o600});await assert.rejects(verifyWorkspaceInstallBundle(verifyInput));unlinkSync(extra);
  const other=join(dir,'copy');linkSync(api,other);await assert.rejects(verifyWorkspaceInstallBundle(verifyInput));unlinkSync(other);
  unlinkSync(api);writeFileSync(other,original,{mode:0o600});symlinkSync(other,api);await assert.rejects(verifyWorkspaceInstallBundle(verifyInput));unlinkSync(api);writeFileSync(api,original,{mode:0o600});
  assert.equal((await verifyWorkspaceInstallBundle(verifyInput)).state,'canonical_bundle_verified');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
