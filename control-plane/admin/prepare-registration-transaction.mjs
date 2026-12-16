import {readFileSync,writeFileSync,lstatSync,realpathSync,openSync,fstatSync,closeSync,constants} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {managedRegistration} from '../src/register-managed-workspace.mjs';
import {registrationTransaction} from '../src/registration-transaction.mjs';
import {cloudflareReader} from '../src/cloudflare-reader.mjs';
import {readCloudflareCredentials} from '../src/cloudflare-credentials.mjs';
try{
 const [path,sha,root,output]=process.argv.slice(2);
 if(process.getuid()!==0||process.argv.length!==6||!path?.startsWith('/opt/isusupro-staging/')&&!path?.startsWith('/root/')||realpathSync(path)!==path||!output?.startsWith('/run/isusu-register.')||!output.endsWith('/transaction.sql'))throw Error();
 const parent=lstatSync(dirname(path));if(parent.uid!==0||parent.mode&0o077||!parent.isDirectory())throw Error();
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);let input;
 try{const s=fstatSync(fd);if(!s.isFile()||s.uid!==0||s.nlink!==1||s.mode&0o077||s.size<1||s.size>16384)throw Error();const b=Buffer.alloc(s.size+1);const n=(await import('node:fs')).readSync(fd,b,0,b.length,null);if(n!==s.size)throw Error();input=JSON.parse(b.subarray(0,n).toString('utf8'));}finally{closeSync(fd);}
 const m=managedRegistration(input);if(m.releaseSha!==sha)throw Error();
 const code=m.slug.replaceAll('-','_');
 for(const prefix of ['/opt/isusupro-instances/','/etc/isusupro-instances/','/var/lib/isusupro-instances/']){try{lstatSync(prefix+code);throw Error('Existing workspace path');}catch(e){if(e.code!=='ENOENT')throw e;}}
 for(const suffix of ['a','w'])for(const type of ['passwd','group']){const result=spawnSync('/usr/bin/getent',[type,'isu-'+code+'-'+suffix],{encoding:'utf8',timeout:5000});if(result.status!==2)throw Error();}
 for(const suffix of ['api','web']){const state=execFileSync('/usr/bin/systemctl',['show','isusupro-'+code+'-'+suffix+'.service','--property=LoadState','--value'],{encoding:'utf8',timeout:5000}).trim();if(state!=='not-found')throw Error();}
 for(const port of [m.webPort,m.apiPort])if(execFileSync('/usr/sbin/ss',['-H','-ltn','sport = :'+port],{encoding:'utf8',timeout:5000}).trim())throw Error();
 const dns=await cloudflareReader(readCloudflareCredentials()).inspectWorkspace({slug:m.slug,workspaceId:m.workspaceId});
 if(dns.decision!=='create_proposal')throw Error('DNS record conflict');
 const commits=['46d7888b47b9d337968831935f41c7af9eb32f47','20c8ccf401f08e5c29edb2d3a7beae40badbb9a3','eb8329367c20050dd402bb62ead7449d4798e879','e4dfffa3963f7b13d55195aa2881ec32c014664d'];
 const git=(...args)=>execFileSync('git',['-C',root,...args],{timeout:10000,maxBuffer:1048576});
 for(const commit of commits)git('merge-base','--is-ancestor',commit,sha);
 const paths=git('ls-tree','-r','--name-only',commits[3],'control-plane/migrations').toString().trim().split('\n').filter(x=>/^control-plane\/migrations\/[0-9]{3}_[a-z_]+\.sql$/.test(x)).sort();
 const evidence=paths.map((path,i)=>{const sourceCommit=commits[i<8?0:i<14?1:i===14?2:3],bytes=git('show',sourceCommit+':'+path);if(!bytes.equals(git('show',sha+':'+path)))throw Error('Migration source mismatch');return {path,sourceCommit,sha256:createHash('sha256').update(bytes).digest('hex')};});
 const sql=registrationTransaction(input,evidence);writeFileSync(output,sql,{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({workspaceId:m.workspaceId,allocationId:m.allocationId,hostname:m.hostname,planId:m.planId,branches:m.branches,ports:[m.webPort,m.apiPort],releaseSha:sha,dns:'name_absent',activation:'disabled'},null,2));
}catch{console.error('Registration preparation rejected. No database or DNS mutation performed.');process.exitCode=1;}
