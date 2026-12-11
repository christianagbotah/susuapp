import {lstatSync,realpathSync,mkdtempSync,writeFileSync,chmodSync,readdirSync,openSync,fstatSync,readFileSync,closeSync,constants} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {createHash} from 'node:crypto';
import {workspaceManifest} from './workspace-manifest.mjs';
import {renderWorkspaceServices} from './workspace-systemd.mjs';
import {renderWorkspacePreview} from './nginx-workspace.mjs';
import {verifyWorkspaceTls} from './workspace-tls.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
function privateDirectory(directory){
 if(typeof directory!=='string'||!isAbsolute(directory)||realpathSync(directory)!==directory||directory==='/'||!directory.startsWith('/tmp/')&&!directory.startsWith('/opt/isusupro-staging/'))throw Error('Dedicated physical commissioning work root required');
 const s=lstatSync(directory);
 if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.geteuid()||(s.mode&0o077)!==0)throw Error('Private owned commissioning work root required');
}
// Reconstruct the entire canonical bundle from the trusted registry and current TLS material.
async function expectedBundle({row,listenAddress,fullchain,privateKey,trustRoots}){
 const m=workspaceManifest(row),services=renderWorkspaceServices(row),nginx=renderWorkspacePreview(row,listenAddress);
 const tls=await verifyWorkspaceTls({row,fullchain,privateKey,trustRoots});
 const code=m.database.slice('isusupro_'.length),files={...services.units,['isusupro-'+code+'.conf']:nginx};
 const manifest={scope:'offline_workspace_install_candidate',workspaceId:m.workspaceId,hostname:m.hostname,releaseSha:m.releaseSha,
  database:m.database,runtimeRole:m.runtimeRole,migrationRole:m.migrationRole,ports:{web:m.webPort,api:m.apiPort},
  accounts:services.accounts,releaseDirectory:services.releaseDirectory,credentialPaths:services.privateCredentialPaths,
  certificatePath:m.configDirectory+'/tls/fullchain.pem',privateKeyPath:m.configDirectory+'/tls/privkey.pem',
  certificateSha256:tls.certificateSha256,certificateExpiresAt:tls.expiresAt,
  requiredChecks:['exact_release_and_recovery_receipt','installed_control_plane_migration_provenance','exclusive_database_and_runtime_role','unused_os_accounts_and_ports','root_owned_runtime_and_private_credentials','approved_tls_trust_root','systemd_and_nginx_validation','loopback_runtime_acceptance','separate_activation_approval'],
  activation:'disabled',installation:'not_authorized'};
 files['manifest.json']=JSON.stringify(manifest,null,2)+'\n';
 const checksums=Object.entries(files).sort(([a],[b])=>a.localeCompare(b)).map(([name,contents])=>digest(contents)+'  '+name).join('\n')+'\n';
 return {m,code,manifest,files:{...files,'SHA256SUMS.txt':checksums}};
}
// Writes an offline candidate only, never system paths, accounts, services,
// DNS or private keys. Caller must use an existing dedicated private work root.
export async function writeWorkspaceInstallBundle({row,listenAddress,outputRoot,fullchain,privateKey,trustRoots}={}){
 privateDirectory(outputRoot);
 const {m,code,manifest,files}=await expectedBundle({row,listenAddress,fullchain,privateKey,trustRoots});
 const dir=mkdtempSync(join(outputRoot,'workspace-'+code+'-'));chmodSync(dir,0o700);
 for(const [name,contents] of Object.entries(files))writeFileSync(join(dir,name),contents,{flag:'wx',mode:0o600});
 return Object.freeze({scope:manifest.scope,directory:dir,workspaceId:m.workspaceId,releaseSha:m.releaseSha,files:Object.freeze(Object.keys(files).filter(n=>n!=='SHA256SUMS.txt').sort()),activation:'disabled',installation:'not_authorized'});
}
function readPrivateFile(directory,name,expected){
 const fd=openSync(join(directory,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const stat=fstatSync(fd),size=Buffer.byteLength(expected);
  if(!stat.isFile()||stat.uid!==process.geteuid()||stat.nlink!==1||(stat.mode&0o777)!==0o600||stat.size!==size)throw Error('Commissioning bundle file not verified');
  const bytes=readFileSync(fd);
  if(!bytes.equals(Buffer.from(expected)))throw Error('Commissioning bundle differs from canonical allocation');
 }finally{closeSync(fd);}
}
// This is a read-only snapshot, NOT installation authority. Revalidate under
// the shared deployment lock immediately before any future privileged operation.
export async function verifyWorkspaceInstallBundle({row,listenAddress,directory,fullchain,privateKey,trustRoots}={}){
 privateDirectory(directory);
 const before=lstatSync(directory);
 const {m,files}=await expectedBundle({row,listenAddress,fullchain,privateKey,trustRoots});
 privateDirectory(directory);
 const names=Object.keys(files).sort(),actual=readdirSync(directory).sort();
 if(JSON.stringify(actual)!==JSON.stringify(names))throw Error('Unexpected commissioning bundle entries');
 for(const name of names)readPrivateFile(directory,name,files[name]);
 const after=lstatSync(directory);
 if(before.dev!==after.dev||before.ino!==after.ino||JSON.stringify(readdirSync(directory).sort())!==JSON.stringify(names))throw Error('Commissioning bundle changed during verification');
 return Object.freeze({scope:'offline_workspace_install_candidate',workspaceId:m.workspaceId,releaseSha:m.releaseSha,hostname:m.hostname,filesVerified:names.length,manifestSha256:digest(files['manifest.json']),state:'canonical_bundle_verified',installation:'not_authorized',activation:'disabled'});
}
