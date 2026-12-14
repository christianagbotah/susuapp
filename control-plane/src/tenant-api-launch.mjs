import {readFileSync,lstatSync,openSync,fstatSync,closeSync,constants} from 'node:fs';
import {join,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const fail=()=>{throw Error('Dedicated API launch configuration invalid');};
const codePattern=/^[a-z][a-z0-9_]{2,22}$/;
// No ambient environment, secret-bearing arguments, or shell evaluation.
export function apiLaunchEnvironment(code,port,dbUrl,jwt,enrollment=false){
 if(typeof enrollment!=='boolean'||enrollment&&(code!=='lightworld_pilot'||port!=='21982'))return fail();
 if(!codePattern.test(code??'')||typeof port!=='string'||!/^2[0-9]{4}$/.test(port)||typeof dbUrl!=='string'||dbUrl.length>4096||/[\x00-\x20\x7f]/.test(dbUrl)||typeof jwt!=='string'||jwt.length<32||jwt.length>4096||/[\x00-\x20\x7f]/.test(jwt))return fail();
 const name='isusupro_'+code;
 let u;try{u=new URL(dbUrl);if(!['postgresql:','postgres:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||!u.port||u.pathname!=='/'+name||decodeURIComponent(u.username)!==name+'_app'||!u.password||u.hash||u.searchParams.get('schema')!=='public'||[...u.searchParams.keys()].length!==1)return fail();}catch{return fail();}
 return {PATH:'/usr/bin:/bin',NODE_ENV:'production',API_BIND_HOST:'127.0.0.1',PORT:port,ISUSU_INSTANCE_CODE:code,ISUSU_DEPLOYMENT_CLASS:'synthetic_preview',DATABASE_URL:dbUrl,JWT_SECRET:jwt,...(enrollment?{ISUSU_PILOT_ENROLLMENT:'1'}:{})};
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
 if(!['db-url','jwt-secret'].includes(name))return fail();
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
// No inherited environment, generic argument forwarding or customer tenant opt-in.
export function parseApiLaunchArgs(args){
 if(!Array.isArray(args)||![3,4].includes(args.length))return fail();
 const [code,port,directory,flag]=args;
 if(typeof directory!=='string'||!isAbsolute(directory))return fail();
 const enrollment=args.length===4;
 if(enrollment&&(flag!=='--pilot-enrollment'||code!=='lightworld_pilot'||port!=='21982'))return fail();
 return {code,port,directory,enrollment};
}
function main(){
 const {code,port,directory,enrollment}=parseApiLaunchArgs(process.argv.slice(2));
 let db,jwt,env,engine;
 try{db=readPrivateCredential(directory,'db-url',code);jwt=readPrivateCredential(directory,'jwt-secret',code);}catch{throw Error('credential_read');}
 try{env=apiLaunchEnvironment(code,port,db,jwt,enrollment);}catch{throw Error('credential_identity');}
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
