import {readFileSync,lstatSync,openSync,fstatSync,closeSync,constants} from 'node:fs';
import {join,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const fail=()=>{throw Error('Dedicated API launch configuration invalid');};
const codePattern=/^[a-z][a-z0-9_]{2,22}$/;
// No ambient environment, secret-bearing arguments, or shell evaluation.
export function apiLaunchEnvironment(code,port,dbUrl,jwt){
 if(!codePattern.test(code??'')||typeof port!=='string'||!/^2[0-9]{4}$/.test(port)||typeof dbUrl!=='string'||dbUrl.length>4096||/[\x00-\x20\x7f]/.test(dbUrl)||typeof jwt!=='string'||jwt.length<32||jwt.length>4096||/[\x00-\x20\x7f]/.test(jwt))return fail();
 const name='isusupro_'+code;
 let u;try{u=new URL(dbUrl);if(!['postgresql:','postgres:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||!u.port||u.pathname!=='/'+name||decodeURIComponent(u.username)!==name+'_app'||!u.password||u.hash||u.searchParams.get('schema')!=='public'||[...u.searchParams.keys()].length!==1)return fail();}catch{return fail();}
 return {PATH:'/usr/bin:/bin',NODE_ENV:'production',API_BIND_HOST:'127.0.0.1',PORT:port,ISUSU_INSTANCE_CODE:code,ISUSU_DEPLOYMENT_CLASS:'synthetic_preview',DATABASE_URL:dbUrl,JWT_SECRET:jwt};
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
export function readPrivateCredential(directory,name){
 if(!['db-url','jwt-secret'].includes(name))return fail();
 const fd=openSync(join(directory,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const s=fstatSync(fd);
  if(!s.isFile()||s.size<1||s.size>4097||(s.mode&0o077)!==0||![0,process.geteuid()].includes(s.uid))return fail();
  const value=readFileSync(fd,'utf8');
  if(Buffer.byteLength(value)>4097)return fail();
  return value.replace(/\r?\n$/,'');
 }finally{closeSync(fd);}
}
function main(){
 const [code,port,directory]=process.argv.slice(2);
 if(process.argv.length!==5||typeof directory!=='string'||!isAbsolute(directory))return fail();
 const env=apiLaunchEnvironment(code,port,readPrivateCredential(directory,'db-url'),readPrivateCredential(directory,'jwt-secret'));
 const runtime=dirname(fileURLToPath(import.meta.url));
 const engine=join(runtime,'node_modules/.prisma/client',packagedEngineName(readFileSync('/etc/os-release','utf8'),process.platform,process.arch,process.versions.openssl));
 if(!lstatSync(engine).isFile())return fail();
 env.PRISMA_QUERY_ENGINE_LIBRARY=engine;
 const child=spawn(process.execPath,['dist/main.js'],{cwd:runtime,env,stdio:'inherit',shell:false});
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
 child.once('error',()=>{console.error('Dedicated API failed to launch');process.exitCode=1;});
 child.once('exit',(code,signal)=>{process.exitCode=code??(signal==='SIGTERM'?0:1);});
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{main();}catch{console.error('Dedicated API launch rejected');process.exitCode=1;}
}
