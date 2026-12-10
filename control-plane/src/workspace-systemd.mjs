import {workspaceManifest,workspaceRuntimePlan} from './workspace-manifest.mjs';
const common=[
 'Type=simple','UMask=0077','NoNewPrivileges=yes','ProtectSystem=strict','ProtectHome=yes',
 'PrivateTmp=yes','PrivateDevices=yes','ProtectKernelTunables=yes','ProtectKernelModules=yes',
 'ProtectControlGroups=yes','RestrictSUIDSGID=yes','RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX',
 'IPAddressDeny=any','IPAddressAllow=localhost','Restart=on-failure','RestartSec=3','TimeoutStopSec=20',
 'KillMode=control-group','TasksMax=128','MemoryMax=768M'
];
const unit=(description,settings)=>['[Unit]','Description='+description,'After=network.target','','[Service]',...settings,...common,''].join('\n');
// Render candidates only: no installation, enablement, user creation or secret access.
export function renderWorkspaceServices(row){
 const m=workspaceManifest(row),plan=workspaceRuntimePlan(row),code=plan.api.ISUSU_INSTANCE_CODE;
 const apiUser='isu-'+code+'-a',webUser='isu-'+code+'-w';
 const root=m.runtimeDirectory+'/releases/'+m.releaseSha;
 const apiName='isusupro-'+code+'-api.service',webName='isusupro-'+code+'-web.service';
 const apiDir=root+'/api',webDir=root+'/web';
 const api=unit('iSusuPro isolated API '+code,[
  'User='+apiUser,'Group='+apiUser,'WorkingDirectory='+apiDir,
  'LoadCredential=db-url:'+m.configDirectory+'/credentials/db-url',
  'LoadCredential=jwt-secret:'+m.configDirectory+'/credentials/jwt-secret',
  'ExecStart=/usr/bin/env -i PATH=/usr/bin:/bin /usr/bin/node '+apiDir+'/tenant-api-launch.mjs '+code+' '+m.apiPort+' %d',
 ]);
 const web=unit('iSusuPro isolated web '+code,[
  'User='+webUser,'Group='+webUser,'WorkingDirectory='+webDir,
  'ExecStart=/usr/bin/env -i PATH=/usr/bin:/bin '+Object.entries(plan.web).map(([k,v])=>k+'='+v).join(' ')+' NEXT_TELEMETRY_DISABLED=1 /usr/bin/node '+webDir+'/server.js',
 ]);
 return Object.freeze({scope:'synthetic_systemd_plan',workspaceId:m.workspaceId,releaseSha:m.releaseSha,releaseDirectory:root,
  accounts:Object.freeze([apiUser,webUser]),privateCredentialPaths:Object.freeze([m.configDirectory+'/credentials/db-url',m.configDirectory+'/credentials/jwt-secret']),
  units:Object.freeze({[apiName]:api,[webName]:web}),activation:'disabled',installation:'not_authorized'});
}
