import {lstatSync,realpathSync,mkdtempSync,writeFileSync,chmodSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {createHash} from 'node:crypto';
import {workspaceManifest} from './workspace-manifest.mjs';
import {renderWorkspaceServices} from './workspace-systemd.mjs';
import {renderWorkspacePreview} from './nginx-workspace.mjs';
import {verifyWorkspaceTls} from './workspace-tls.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
// Writes an offline candidate only, never system paths, accounts, services,
// DNS or private keys. Caller must use an existing dedicated private work root.
export async function writeWorkspaceInstallBundle({row,listenAddress,outputRoot,fullchain,privateKey,trustRoots}={}){
 const m=workspaceManifest(row),services=renderWorkspaceServices(row),nginx=renderWorkspacePreview(row,listenAddress);
 if(typeof outputRoot!=='string'||!isAbsolute(outputRoot)||realpathSync(outputRoot)!==outputRoot||outputRoot==='/'||!outputRoot.startsWith('/tmp/')&&!outputRoot.startsWith('/opt/isusupro-staging/'))throw Error('Dedicated physical commissioning work root required');
 const s=lstatSync(outputRoot);
 if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.geteuid()||(s.mode&0o077)!==0)throw Error('Private owned commissioning work root required');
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
 const dir=mkdtempSync(join(outputRoot,'workspace-'+code+'-'));chmodSync(dir,0o700);
 for(const [name,contents] of Object.entries({...files,'SHA256SUMS.txt':checksums}))writeFileSync(join(dir,name),contents,{flag:'wx',mode:0o600});
 return Object.freeze({scope:manifest.scope,directory:dir,workspaceId:m.workspaceId,releaseSha:m.releaseSha,files:Object.freeze(Object.keys(files).sort()),activation:'disabled',installation:'not_authorized'});
}
