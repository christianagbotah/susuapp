import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderWorkspaceServices} from './workspace-systemd.mjs';
import {apiLaunchEnvironment,boundSubscriptionEnvironment,mfaLaunchEnvironment,parseApiLaunchArgs,packagedEngineName,readPrivateCredential,systemdCredentialMount} from './tenant-api-launch.mjs';
import {mkdtempSync,writeFileSync,chmodSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const row={workspaceId:'00000000-0000-4000-8000-000000000001',slug:'sample-one',hosting:'managed',releaseSha:'a'.repeat(40),webPort:21001,apiPort:21002};
test('isolated services pin exact release, users and ports; secrets only in API credentials',()=>{
 const p=renderWorkspaceServices({...row,JWT_SECRET:'not-a-value-for-unit',DATABASE_URL:'not-a-url-for-unit'});
 const a=p.units['isusupro-sample_one-api.service'],w=p.units['isusupro-sample_one-web.service'];
 assert.equal(p.activation,'disabled');assert.equal(p.installation,'not_authorized');assert.deepEqual(p.accounts,['isu-sample_one-a','isu-sample_one-w']);
 assert.match(a,/User=isu-sample_one-a/);assert.match(w,/User=isu-sample_one-w/);
 assert.ok(a.includes(p.releaseDirectory+'/api/tenant-api-launch.mjs sample_one 21002 %d'));
 assert.ok(w.includes(p.releaseDirectory+'/web/server.js'));assert.match(w,/ISUSU_API_BASE=http:\/\/127\.0\.0\.1:21002\/api\/v1/);
 assert.match(a,/LoadCredential=db-url:/);assert.match(a,/LoadCredential=jwt-secret:/);assert.doesNotMatch(w,/LoadCredential|JWT_SECRET|DATABASE_URL/);
 for(const u of [a,w]){assert.match(u,/ExecStart=\/usr\/bin\/env -i /);assert.match(u,/IPAddressDeny=any/);assert.match(u,/ProtectSystem=strict/);assert.doesNotMatch(u,/\[Install\]|not-a-value-for-unit|not-a-url-for-unit|\/current\//);}
 const b=renderWorkspaceServices({...row,workspaceId:'00000000-0000-4000-8000-000000000002',slug:'sample-two',webPort:21003,apiPort:21004});
 assert.notEqual(p.releaseDirectory,b.releaseDirectory);assert.ok(b.accounts.every(x=>!p.accounts.includes(x)));
});
test('reject invalid allocation and path injection',()=>{
 for(const x of [{slug:'bad\nExecStart=evil'},{releaseSha:'../other'},{apiPort:4000},{hosting:'client'},{webPort:21002}])assert.throws(()=>renderWorkspaceServices({...row,...x}));
});
test('API launcher accepts only exact dedicated loopback identity and explicit credentials',()=>{
 const url='postgresql://isusupro_sample_one_app:fixture@127.0.0.1:5432/isusupro_sample_one?schema=public',jwt='x'.repeat(32);
 const env=apiLaunchEnvironment('sample_one','21002',url,jwt);
 assert.equal(env.DATABASE_URL,url);assert.equal(env.JWT_SECRET,jwt);assert.equal(env.NODE_ENV,'production');assert.equal(env.PORT,'21002');assert.equal(env.API_BIND_HOST,'127.0.0.1');assert.equal(env.NODE_OPTIONS,undefined);
 for(const bad of [url.replace('127.0.0.1','localhost'),url.replace('sample_one_app','sample_two_app'),url.replace('/isusupro_sample_one?','/isusupro_sample_two?'),url+'&schema=public',url+'&options=x',url+'#other'])assert.throws(()=>apiLaunchEnvironment('sample_one','21002',bad,jwt));
 assert.throws(()=>apiLaunchEnvironment('sample_one','4000',url,jwt));assert.throws(()=>apiLaunchEnvironment('sample_one','21002',url,'short'));assert.throws(()=>apiLaunchEnvironment('sample_one','21002',url,jwt+'\n'));
});

test('selects exact supported packaged Prisma engine, refuses unknown or incompatible platform',()=>{
 assert.equal(packagedEngineName('NAME="AlmaLinux"\nID="almalinux"\n','linux','x64','3.5.9'),'libquery_engine-rhel-openssl-3.0.x.so.node');
 assert.equal(packagedEngineName('ID=ubuntu\n','linux','x64','3.0.16'),'libquery_engine-debian-openssl-3.0.x.so.node');
 for(const args of [['ID=unknown','linux','x64','3.0.0'],['ID=ubuntu','linux','arm64','3.0.0'],['ID=ubuntu','linux','x64','1.1.1'],['ID=ubuntu','darwin','x64','3.0.0']])assert.throws(()=>packagedEngineName(...args));
});
test('credential reader refuses links, exposed permissions and unexpected filenames',()=>{
 const dir=mkdtempSync(join(tmpdir(),'isu-credential-fixture-'));
 try{
  const p=join(dir,'db-url');writeFileSync(p,'fixture-only\n',{mode:0o600});
  assert.equal(readPrivateCredential(dir,'db-url'),'fixture-only');
  chmodSync(p,0o644);assert.throws(()=>readPrivateCredential(dir,'db-url'));chmodSync(p,0o440);assert.throws(()=>readPrivateCredential(dir,'db-url','sample_one'));
  chmodSync(p,0o600);symlinkSync(p,join(dir,'jwt-secret'));assert.throws(()=>readPrivateCredential(dir,'jwt-secret'));
  assert.throws(()=>readPrivateCredential(dir,'../db-url'));
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('ACL-backed credentials accepted only on the exact protected systemd mount',()=>{
 const dir='/run/credentials/isusupro-sample_one-api.service',metadata={isDirectory:()=>true,uid:0,gid:0,mode:0o550};
 const mount='123 1 0:48 / '+dir+' ro,nosuid,nodev,noexec,relatime - tmpfs tmpfs rw,size=1024k\n';
 assert.equal(systemdCredentialMount(dir,'sample_one',metadata,mount),true);
 for(const args of [
  [dir,'sample_two',metadata,mount],['/tmp/credentials','sample_one',metadata,mount],
  [dir,'sample_one',{...metadata,uid:1000},mount],[dir,'sample_one',{...metadata,mode:0o755},mount],
  [dir,'sample_one',metadata,mount.replace('ro,nosuid','rw,nosuid')],
  [dir,'sample_one',metadata,mount.replace('tmpfs tmpfs','ext4 /dev/sda')],
  [dir,'sample_one',metadata,mount.replace('nodev,','')],
  [dir,'sample_one',metadata,mount+mount]
 ])assert.equal(systemdCredentialMount(...args),false);
});

test('enrollment opt-in survives the isolated launcher only for the exact internal pilot',()=>{
 const dir='/run/credentials/isusupro-lightworld_pilot-api.service',args=['lightworld_pilot','21982',dir],jwt='x'.repeat(32);
 const url='postgresql://isusupro_lightworld_pilot_app:fixture@127.0.0.1:5432/isusupro_lightworld_pilot?schema=public';
 assert.equal(parseApiLaunchArgs(args).enrollment,false);
 assert.equal(parseApiLaunchArgs([...args,'--pilot-enrollment']).enrollment,true);
 assert.equal(apiLaunchEnvironment(...args.slice(0,2),url,jwt).ISUSU_PILOT_ENROLLMENT,undefined);
 assert.equal(apiLaunchEnvironment(...args.slice(0,2),url,jwt,true).ISUSU_PILOT_ENROLLMENT,'1');
 for(const bad of [[...args,'--unknown'],[...args,'--pilot-enrollment','extra'],['sample_one','21982',dir,'--pilot-enrollment'],['lightworld_pilot','21983',dir,'--pilot-enrollment']])assert.throws(()=>parseApiLaunchArgs(bad));
 assert.throws(()=>apiLaunchEnvironment('lightworld_pilot','21983',url,jwt,true));
 assert.throws(()=>apiLaunchEnvironment('lightworld_pilot','21982',url,jwt,'1'));
 assert.throws(()=>apiLaunchEnvironment('sample_one','21982',url,jwt,true));
 const defaultPlan=renderWorkspaceServices({...row,slug:'lightworld-pilot',apiPort:21982,webPort:21981});
 for(const unit of Object.values(defaultPlan.units)){assert.doesNotMatch(unit,/--pilot-enrollment|ISUSU_PILOT_ENROLLMENT/);}
});

test('bound subscription uses a separate exact tenant reader and explicit credential slot',()=>{
 const tenant='12345678-1234-4234-8234-123456789abc',code='sample_one',dir='/run/credentials/isusupro-sample_one-api.service';
 const config={tenant,hostname:'sample-one-isusu.lightworldtech.com',minimumRevision:1,readerUrl:'postgresql://lwsaas_product_'+tenant.replaceAll('-','')+':fixture@127.0.0.1:5432/lightworld_saas?schema=saas'};
 const raw=JSON.stringify(config),url='postgresql://isusupro_sample_one_app:fixture@127.0.0.1:5432/isusupro_sample_one?schema=public',jwt='x'.repeat(32);
 assert.equal(parseApiLaunchArgs([code,'21002',dir]).bound,false);
 assert.equal(parseApiLaunchArgs([code,'21002',dir,'--bound-subscription']).bound,true);
 const env=apiLaunchEnvironment(code,'21002',url,jwt,false,raw);
 assert.deepEqual(boundSubscriptionEnvironment(code,raw),{ISUSU_SUBSCRIPTION_MODE:'bound_trial_rehearsal',ISUSU_SAAS_TENANT_ID:tenant,ISUSU_SAAS_HOSTNAME:config.hostname,ISUSU_SAAS_MIN_REVISION:'1',ISUSU_SAAS_READER_URL:config.readerUrl});
 assert.equal(env.DATABASE_URL,url);assert.equal(env.ISUSU_PILOT_ENROLLMENT,undefined);
 assert.equal(env.ISUSU_SAAS_READER_URL,config.readerUrl);
 assert.equal(apiLaunchEnvironment(code,'21002',url,jwt).ISUSU_SUBSCRIPTION_MODE,undefined);
 for(const bad of [
  {...config,hostname:'sample-two-isusu.lightworldtech.com'},{...config,tenant:'00000000-0000-4000-8000-000000000001'},
  {...config,minimumRevision:0},{...config,minimumRevision:'1'},{...config,minimumRevision:1000001},{...config,extra:true},
  ...['localhost','192.0.2.1'].map(h=>({...config,readerUrl:config.readerUrl.replace('127.0.0.1',h)})),
  ...['?schema=public','?schema=saas&schema=saas','?schema=saas&options=x','?schema=saas#other'].map(q=>({...config,readerUrl:config.readerUrl.split('?')[0]+q})),
  {...config,readerUrl:config.readerUrl.replace('/lightworld_saas?','/isusupro_sample_one?')},
  {...config,readerUrl:config.readerUrl.replace(':fixture@','@')}
 ])assert.throws(()=>boundSubscriptionEnvironment(code,JSON.stringify(bad)),/Dedicated API launch configuration invalid/);
 for(const bad of ['','null','[]','{',' '.repeat(4097)])assert.throws(()=>boundSubscriptionEnvironment(code,bad));
 for(const c of ['lightworld_pilot','sample_two','sample__one','sample_one_','admin'])assert.throws(()=>boundSubscriptionEnvironment(c,raw));
 for(const bad of [[code,'21002','/tmp','--bound-subscription'],[code,'21002','/run/credentials/isusupro-sample_two-api.service','--bound-subscription'],['lightworld_pilot','21982','/run/credentials/isusupro-lightworld_pilot-api.service','--bound-subscription'],[code,'21002',dir,'--bound-subscription','--pilot-enrollment']])assert.throws(()=>parseApiLaunchArgs(bad));
 assert.throws(()=>apiLaunchEnvironment(code,'21002',url,jwt,true,raw));
 const defaultPlan=renderWorkspaceServices(row);
 for(const unit of Object.values(defaultPlan.units))assert.doesNotMatch(unit,/bound-subscription|ISUSU_SAAS_|ISUSU_SUBSCRIPTION_MODE/);
});
test('bound credential accepts only protected regular files and rejects symlinks',()=>{
 const dir=mkdtempSync(join(tmpdir(),'isu-bound-fixture-'));
 try{
  const path=join(dir,'bound-subscription');
  writeFileSync(path,'fixture-only\n',{mode:0o600});
  assert.equal(readPrivateCredential(dir,'bound-subscription','sample_one'),'fixture-only');
  chmodSync(path,0o644);assert.throws(()=>readPrivateCredential(dir,'bound-subscription','sample_one'));
  symlinkSync(path,join(dir,'db-url'));assert.throws(()=>readPrivateCredential(dir,'db-url','sample_one'));
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('MFA keyring only enters the dedicated explicitly opted-in API service',()=>{
 const code='sample_one',port='21002',dir='/run/credentials/isusupro-sample_one-api.service',jwt='x'.repeat(32);
 const url='postgresql://isusupro_sample_one_app:fixture@127.0.0.1:5432/isusupro_sample_one?schema=public';
 const k={id:'fixture_v1',key:Buffer.alloc(32,5).toString('base64url')};
 const ring=JSON.stringify({active:k.id,keys:[k]});
 assert.deepEqual(mfaLaunchEnvironment(ring),{ISUSU_MFA_MODE:'isolated_rehearsal',ISUSU_MFA_KEYRING:ring});
 assert.equal(apiLaunchEnvironment(code,port,url,jwt).ISUSU_MFA_KEYRING,undefined);
 assert.equal(apiLaunchEnvironment(code,port,url,jwt,false,null,ring).ISUSU_MFA_KEYRING,ring);
 assert.equal(parseApiLaunchArgs([code,port,dir,'--mfa-rehearsal']).mfa,true);
 assert.equal(parseApiLaunchArgs([code,port,dir,'--bound-subscription','--mfa-rehearsal']).mfa,true);
 for(const a of [[code,port,'/tmp','--mfa-rehearsal'],[code,port,dir,'--mfa-rehearsal','--bound-subscription'],[code,port,dir,'--mfa-rehearsal','--mfa-rehearsal']])assert.throws(()=>parseApiLaunchArgs(a));
 for(const raw of ['{}',JSON.stringify({active:'other',keys:[k]}),JSON.stringify({active:k.id,keys:[k,k]}),JSON.stringify({active:k.id,keys:[{...k,key:'short'}]})])assert.throws(()=>mfaLaunchEnvironment(raw));
});
