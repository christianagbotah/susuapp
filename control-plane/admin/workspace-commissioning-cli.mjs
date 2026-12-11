// Private operator command. This assembles/verifies an installation candidate;
// it does not create accounts, modify installed services, provision DNS or activate.
import {openSync,closeSync,fstatSync,lstatSync,realpathSync,readFileSync,constants} from 'node:fs';
import {isAbsolute,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {workspaceManifest} from '../src/workspace-manifest.mjs';
import {writeWorkspaceInstallBundle,verifyWorkspaceInstallBundle} from '../src/workspace-install-bundle.mjs';
import {isIPv4} from 'node:net';

function privateRoot(path){
 if(typeof path!=='string'||!isAbsolute(path)||!path.startsWith('/opt/isusupro-staging/')&&!path.startsWith('/tmp/')||realpathSync(path)!==path)throw Error('Private staging directory required');
 const s=lstatSync(path);
 if(!s.isDirectory()||s.uid!==process.geteuid()||(s.mode&0o777)!==0o700)throw Error('Private staging directory required');
 return path;
}
function readSlot(root,name,max){
 const fd=openSync(join(root,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const s=fstatSync(fd);
  if(!s.isFile()||s.uid!==process.geteuid()||s.nlink!==1||![0o400,0o600].includes(s.mode&0o777)||s.size<1||s.size>max)throw Error('Protected input slot required');
  const b=readFileSync(fd);
  if(b.length!==s.size||b.length>max)throw Error('Input changed');
  return b.toString('utf8');
 }finally{closeSync(fd);}
}
function exactKeys(value,names){
 if(!value||typeof value!=='object'||Array.isArray(value)||JSON.stringify(Object.keys(value).sort())!==JSON.stringify([...names].sort()))throw Error('Unexpected commissioning input fields');
}
export async function runWorkspaceCommissioning(mode,root,bundleDirectory){
 if(!['prepare','verify'].includes(mode)||mode==='prepare'&&bundleDirectory!==undefined||mode==='verify'&&typeof bundleDirectory!=='string')throw Error('Unexpected commissioning mode');
 root=privateRoot(root);
 const input=JSON.parse(readSlot(root,'allocation.json',16384));
 exactKeys(input,['allocation','listenAddress','purpose']);
 if(input.purpose!=='synthetic_preview_commissioning'||!isIPv4(input.listenAddress))throw Error('Non-activating commissioning inputs required');
 exactKeys(input.allocation,['workspaceId','slug','hosting','releaseSha','webPort','apiPort']);
 const m=workspaceManifest(input.allocation);
 const settings={row:input.allocation,listenAddress:input.listenAddress,fullchain:readSlot(root,'fullchain.pem',131072),privateKey:readSlot(root,'privkey.pem',32768),trustRoots:readSlot(root,'trust-roots.pem',262144)};
 if(mode==='verify'){
  privateRoot(bundleDirectory);
  if(dirname(bundleDirectory)!==root)throw Error('Bundle outside the commissioning input directory');
  return verifyWorkspaceInstallBundle({...settings,directory:bundleDirectory});
 }
 const generated=await writeWorkspaceInstallBundle({...settings,outputRoot:root});
 const verified=await verifyWorkspaceInstallBundle({...settings,directory:generated.directory});
 if(verified.workspaceId!==m.workspaceId||verified.releaseSha!==m.releaseSha)throw Error('Commissioning receipt mismatch');
 return Object.freeze({...verified,directory:generated.directory});
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{
  const [mode,root,bundle]=process.argv.slice(2);
  if(process.argv.length!==(mode==='prepare'?4:5))throw Error('Invalid argument count');
  const receipt=await runWorkspaceCommissioning(mode,root,bundle);
  process.stdout.write(JSON.stringify(receipt,null,2)+'\n');
 }catch{
  // Input values and TLS library exceptions may include private material.
  console.error('Workspace commissioning candidate rejected. No installation or activation performed.');
  process.exitCode=1;
 }
}
