import {readFileSync,lstatSync,openSync,fstatSync,closeSync,constants} from 'node:fs';
import {join,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const fail=()=>{throw Error('Dedicated API launch configuration invalid');};
const codePattern=/^[a-z][a-z0-9_]{2,22}$/;
// No ambient environment, secret-bearing arguments, or shell evaluation.
// The independently commissioned central registry is never a product database.
const tenantPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const slugPattern=/^[a-z][a-z0-9-]{1,21}[a-z0-9]$/;
const reservedSlugs=new Set(['www','api','admin','demo','billing','support','mail','auth','login','app','apps','status','portal','assets','static','cdn','plans','localhost','isusupro','lightworld','root','postgres','system','test','staging','origin','saas','ci','dist']);
export function boundSubscriptionEnvironment(code,raw){
 if(typeof code!=='string'||!codePattern.test(code)||code==='lightworld_pilot'||typeof raw!=='string'||Buffer.byteLength(raw)>4096)return fail();
 const slug=code.replaceAll('_','-');
 if(!slugPattern.test(slug)||slug.includes('--')||reservedSlugs.has(slug))return fail();
 let config;try{config=JSON.parse(raw);}catch{return fail();}
 const keys=['tenant','hostname','minimumRevision','readerUrl'];
 if(!config||Array.isArray(config)||typeof config!=='object'||Object.keys(config).length!==keys.length||!keys.every(k=>Object.hasOwn(config,k)))return fail();
 const {tenant,hostname,minimumRevision,readerUrl}=config;
 if(typeof tenant!=='string'||!tenantPattern.test(tenant)||hostname!==slug+'-isusu.lightworldtech.com'||!Number.isSafeInteger(minimumRevision)||minimumRevision<1||minimumRevision>1000000||typeof readerUrl!=='string'||/[\x00-\x20\x7f]/.test(readerUrl))return fail();
 try{
  const u=new URL(readerUrl);
  if(!['postgresql:','postgres:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||!u.port||u.pathname!=='/lightworld_saas'||decodeURIComponent(u.username)!=='lwsaas_product_'+tenant.replaceAll('-','')||!u.password||u.hash||u.searchParams.getAll('schema').length!==1||u.searchParams.get('schema')!=='saas'||[...u.searchParams.keys()].length!==1)return fail();
 }catch{return fail();}
 return {ISUSU_SUBSCRIPTION_MODE:'bound_trial_rehearsal',ISUSU_SAAS_TENANT_ID:tenant,ISUSU_SAAS_HOSTNAME:hostname,ISUSU_SAAS_MIN_REVISION:String(minimumRevision),ISUSU_SAAS_READER_URL:readerUrl};
}
export function mfaLaunchEnvironment(raw){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>2048)return fail();
 try{
  const r=JSON.parse(raw);
  if(!r||Object.keys(r).sort().join(',')!=='active,keys'||typeof r.active!=='string'||!Array.isArray(r.keys)||r.keys.length<1||r.keys.length>4)return fail();
  const ids=new Set();
  for(const k of r.keys){
   if(!k||Object.keys(k).sort().join(',')!=='id,key'||typeof k.id!=='string'||!/^[a-z][a-z0-9_-]{0,31}$/.test(k.id)||typeof k.key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(k.key)||Buffer.from(k.key,'base64url').length!==32||Buffer.from(k.key,'base64url').toString('base64url')!==k.key||ids.has(k.id))return fail();
   ids.add(k.id);
  }
  if(!ids.has(r.active))return fail();
  return {ISUSU_MFA_MODE:'isolated_rehearsal',ISUSU_MFA_KEYRING:raw};
 }catch{return fail();}
}
export function apiLaunchEnvironment(code,port,dbUrl,jwt,enrollment=false,boundCredential=null,mfaCredential=null){
 if(boundCredential!==null&&enrollment)return fail();
 if(typeof enrollment!=='boolean'||enrollment&&(code!=='lightworld_pilot'||port!=='21982'))return fail();
 if(!codePattern.test(code??'')||typeof port!=='string'||!/^2[0-9]{4}$/.test(port)||typeof dbUrl!=='string'||dbUrl.length>4096||/[\x00-\x20\x7f]/.test(dbUrl)||typeof jwt!=='string'||jwt.length<32||jwt.length>4096||/[\x00-\x20\x7f]/.test(jwt))return fail();
 const name='isusupro_'+code;
 let u;try{u=new URL(dbUrl);if(!['postgresql:','postgres:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||!u.port||u.pathname!=='/'+name||decodeURIComponent(u.username)!==name+'_app'||!u.password||u.hash||u.searchParams.get('schema')!=='public'||[...u.searchParams.keys()].length!==1)return fail();}catch{return fail();}
 return {PATH:'/usr/bin:/bin',NODE_ENV:'production',API_BIND_HOST:'127.0.0.1',PORT:port,ISUSU_INSTANCE_CODE:code,ISUSU_DEPLOYMENT_CLASS:'synthetic_preview',DATABASE_URL:dbUrl,JWT_SECRET:jwt,...(enrollment?{ISUSU_PILOT_ENROLLMENT:'1'}:{}),...(boundCredential===null?{}:boundSubscriptionEnvironment(code,boundCredential)),...(mfaCredential===null?{}:mfaLaunchEnvironment(mfaCredential))};
}
// Only the packaged x64 Linux/OpenSSL 3 engines are supported by this candidate.
export function packagedEngineName(osRelease,platform,arch,openssl){
 if(platform!=='linux'||arch!=='x64'||!/^3\./.test(openssl??'')||typeof osRelease!=='string')return fail();
 const match=/^ID="?([a-z0-9_-]+)"?$/m.exec(osRelease);
 if(!match)return fail();
 const id=match[1];
 const family=['almalinux','rhel','rocky','centos','fedora'].includes(id)?'rhel':['ubuntu','debian'].includes(id)?'debian':null;
 if(!family)return fail();
 return 'libquery_engine-'+family+'-openssl-3.0.x.so.node';
}
// systemd >=254 may grant the service UID access through an ACL, presenting
// root:root mode 0440. Accept this only at the exact service-owned credential
// mount, not at arbitrary input paths or for group-readable operator files.
export function systemdCredentialMount(directory,code,metadata,mountInfo){
 if(typeof code!=='string'||!codePattern.test(code)||directory!=='/run/credentials/isusupro-'+code+'-api.service'||!metadata?.isDirectory?.()||metadata.uid!==0||metadata.gid!==0||![0o500,0o550,0o700,0o750].includes(metadata.mode&0o777)||typeof mountInfo!=='string')return false;
 const records=mountInfo.split('\n').map(line=>line.split(' ')).filter(parts=>parts[4]===directory);
 if(records.length!==1)return false;
 const fields=records[0],sep=fields.indexOf('-'),options=new Set(fields[5]?.split(','));
 return sep>5&&['tmpfs','ramfs'].includes(fields[sep+1])&&['ro','nosuid','nodev','noexec'].every(x=>options.has(x));
}
export function readPrivateCredential(directory,name,code){
 if(!['db-url','jwt-secret','bound-subscription','mfa-keyring'].includes(name))return fail();
 const fd=openSync(join(directory,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const s=fstatSync(fd);
  if(!s.isFile()||s.nlink!==1||s.size<1||s.size>4097||![0,process.geteuid()].includes(s.uid))return fail();
  const mode=s.mode&0o777;
  if(![0o400,0o600].includes(mode)){
   if(mode!==0o440||s.uid!==0||s.gid!==0||directory!=='/run/credentials/isusupro-'+code+'-api.service'||!systemdCredentialMount(directory,code,lstatSync(directory),readFileSync('/proc/self/mountinfo','utf8')))return fail();
  }
  const value=readFileSync(fd,'utf8');
  if(Buffer.byteLength(value)>4097)return fail();
  return value.replace(/\r?\n$/,'');
 }finally{closeSync(fd);}
}
// Only a root-managed service command may pass this non-secret opt-in.
// No inherited environment or generic argument forwarding. Bound trial mode is separate from pilot enrollment.
export function parseApiLaunchArgs(args){
 if(!Array.isArray(args)||![3,4,5].includes(args.length))return fail();
 const [code,port,directory,...flags]=args;
 if(typeof directory!=='string'||!isAbsolute(directory))return fail();
 const enrollment=flags.includes('--pilot-enrollment'),bound=flags.includes('--bound-subscription'),mfa=flags.includes('--mfa-rehearsal');
 if(flags.some(f=>!['--pilot-enrollment','--bound-subscription','--mfa-rehearsal'].includes(f))||new Set(flags).size!==flags.length||enrollment&&bound||mfa&&flags.at(-1)!=='--mfa-rehearsal')return fail();
 if(enrollment&&(code!=='lightworld_pilot'||port!=='21982'))return fail();
 if(bound&&(!codePattern.test(code??'')||code==='lightworld_pilot'||directory!=='/run/credentials/isusupro-'+code+'-api.service'))return fail();
 if(mfa&&(!codePattern.test(code??'')||directory!=='/run/credentials/isusupro-'+code+'-api.service'))return fail();
 return {code,port,directory,enrollment,bound,mfa};
}
function main(){
 const {code,port,directory,enrollment,bound,mfa}=parseApiLaunchArgs(process.argv.slice(2));
 let db,jwt,env,engine,credential=null,mfaCredential=null;
 try{db=readPrivateCredential(directory,'db-url',code);jwt=readPrivateCredential(directory,'jwt-secret',code);if(bound)credential=readPrivateCredential(directory,'bound-subscription',code);if(mfa)mfaCredential=readPrivateCredential(directory,'mfa-keyring',code);}catch{throw Error('credential_read');}
 try{env=apiLaunchEnvironment(code,port,db,jwt,enrollment,credential,mfaCredential);}catch{throw Error('credential_identity');}
 const runtime=dirname(fileURLToPath(import.meta.url));
 try{engine=join(runtime,'node_modules/.prisma/client',packagedEngineName(readFileSync('/etc/os-release','utf8'),process.platform,process.arch,process.versions.openssl));if(!lstatSync(engine).isFile())return fail();}catch{throw Error('packaged_engine');}
 env.PRISMA_QUERY_ENGINE_LIBRARY=engine;
 const child=spawn(process.execPath,['dist/main.js'],{cwd:runtime,env,stdio:'inherit',shell:false});
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
 child.once('error',()=>{console.error('Dedicated API failed to launch');process.exitCode=1;});
 child.once('exit',(code,signal)=>{process.exitCode=code??(signal==='SIGTERM'?0:1);});
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{main();}catch(error){const phase=['credential_read','credential_identity','packaged_engine'].includes(error?.message)?error.message:'configuration';console.error('Dedicated API launch rejected: '+phase);process.exitCode=1;}
}
