import {readFileSync,lstatSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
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
function credential(directory,name){
 const p=join(directory,name),s=lstatSync(p);
 if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>4097)return fail();
 return readFileSync(p,'utf8').replace(/\r?\n$/,'');
}
function main(){
 const [code,port,directory]=process.argv.slice(2);
 if(process.argv.length!==5||typeof directory!=='string'||!isAbsolute(directory))return fail();
 const env=apiLaunchEnvironment(code,port,credential(directory,'db-url'),credential(directory,'jwt-secret'));
 const child=spawn('/usr/bin/node',['dist/main.js'],{env,stdio:'inherit',shell:false});
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
 child.once('error',()=>{console.error('Dedicated API failed to launch');process.exitCode=1;});
 child.once('exit',(code,signal)=>{process.exitCode=code??(signal==='SIGTERM'?0:1);});
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{main();}catch{console.error('Dedicated API launch rejected');process.exitCode=1;}
}
