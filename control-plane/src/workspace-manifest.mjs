import {managedHostname} from './dns-policy.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sha=/^[a-f0-9]{40}$/;
/** Derive a dedicated deployment plan from a trusted registry row; no side effects. */
export function workspaceManifest({workspaceId,slug,hosting,releaseSha,webPort,apiPort}){
 if(typeof workspaceId!=='string'||!uuid.test(workspaceId)||hosting!=='managed'||typeof releaseSha!=='string'||!sha.test(releaseSha))throw new Error('Invalid deployment identity');
 const hostname=managedHostname(slug),code=slug.replaceAll('-','_'),database=`isusupro_${code}`;
 if(![webPort,apiPort].every(p=>Number.isSafeInteger(p)&&p>=20000&&p<=29999)||webPort===apiPort)throw new Error('Dedicated port allocation required');
 return Object.freeze({workspaceId,slug,hostname,releaseSha,database,runtimeRole:`${database}_app`,migrationRole:`${database}_migration`,webPort,apiPort,webBind:'127.0.0.1',apiBind:'127.0.0.1',deploymentClass:'synthetic_preview',activation:'disabled',stateDirectory:`/var/lib/isusupro-instances/${code}`,configDirectory:`/etc/isusupro-instances/${code}`,runtimeDirectory:`/opt/isusupro-instances/${code}`});
}
/** Check the entire inventory, not only the candidate. Ports and names are globally exclusive within this product. */
export function assertUniqueManifests(entries){
 if(!Array.isArray(entries))throw new Error('Invalid workspace inventory');
 const seen={ids:new Set(),hosts:new Set(),databases:new Set(),ports:new Set()};
 for(const entry of entries){const m=workspaceManifest(entry);for(const [key,value] of [['ids',m.workspaceId.toLowerCase()],['hosts',m.hostname],['databases',m.database],['ports',m.webPort],['ports',m.apiPort]]){if(seen[key].has(value))throw new Error('Workspace allocation conflict');seen[key].add(value);}}
}
/** Exact hostname only. Never infer a tenant from arbitrary Host or forwarded host. */
export function resolveWorkspace(host,entries){
 assertUniqueManifests(entries);
 if(typeof host!=='string'||host!==host.toLowerCase()||!/^[a-z0-9.-]+$/.test(host))return null;
 const row=entries.find(r=>managedHostname(r.slug)===host);
 return row?workspaceManifest(row):null;
}

/** Read-only synthetic preflight. Inventories must be complete and explicitly supplied by a trusted caller.
 * A conflict-free snapshot is planning evidence, never a reservation or authorization. */
export function workspacePreflight({candidate,inventory,observedAt,now=new Date()}){
 const m=workspaceManifest(candidate);const checkedAt=Date.parse(observedAt),current=+now;
 if(typeof observedAt!=='string'||!Number.isFinite(checkedAt)||new Date(checkedAt).toISOString()!==observedAt||!Number.isFinite(current)||checkedAt>current||current-checkedAt>300000)throw Error('Fresh inventory timestamp required');
 if(!inventory||inventory.complete!==true||inventory.purpose!=='synthetic_rehearsal')throw Error('Complete synthetic inventory required');
 const checked=(v,valid)=>{if(!Array.isArray(v)||v.length>100000||v.some(x=>!valid(x))||new Set(v).size!==v.length)throw Error('Invalid inventory');return new Set(v);};
 const name=v=>typeof v==='string'&&v.length>0&&v.length<=253&&!/[\x00-\x1f\x7f]/.test(v);
 const ports=checked(inventory.ports,v=>Number.isSafeInteger(v)&&v>=1&&v<=65535);
 const hosts=checked(inventory.hostnames,v=>name(v)&&v===v.toLowerCase()&&/^[a-z0-9.-]+$/.test(v)&&!v.endsWith('.'));
 const databases=checked(inventory.databases,name),roles=checked(inventory.roles,name),paths=checked(inventory.paths,v=>name(v)&&v.startsWith('/')&&!v.endsWith('/')&&!v.split('/').some(x=>x==='.'||x==='..')&&!v.includes('//'));
 if(!Array.isArray(inventory.allocations)||inventory.allocations.length>5000)throw Error('Invalid allocations');
 assertUniqueManifests(inventory.allocations);
 const conflicts=[];
 try{assertUniqueManifests([...inventory.allocations,candidate]);}catch{conflicts.push('allocation_conflict');}
 if(ports.has(m.webPort)||ports.has(m.apiPort))conflicts.push('occupied_port');
 if(hosts.has(m.hostname))conflicts.push('existing_hostname');
 if(databases.has(m.database))conflicts.push('existing_database');
 if(roles.has(m.runtimeRole)||roles.has(m.migrationRole))conflicts.push('existing_role');
 if([m.stateDirectory,m.configDirectory,m.runtimeDirectory].some(p=>paths.has(p)||[...paths].some(v=>v.startsWith(p+'/'))))conflicts.push('existing_workspace_path');
 return Object.freeze({purpose:'synthetic_rehearsal',workspaceId:m.workspaceId,observedAt,releaseSha:m.releaseSha,state:conflicts.length?'review_required':'no_conflicts_observed',conflicts:Object.freeze(conflicts),reservation:'not_granted',activation:'disabled'});
}

/** Non-secret runtime settings generated from the same immutable allocation.
 * These are candidate settings, not an installer, secret resolver or authorization.
 * The operator must use a clean process environment and independently verify
 * the reserved port owners, migration state and per-tenant credentials. */
export function workspaceRuntimePlan(row){
 const m=workspaceManifest(row),code=m.database.slice('isusupro_'.length);
 return Object.freeze({
  scope:'synthetic_runtime_plan',workspaceId:m.workspaceId,releaseSha:m.releaseSha,
  web:Object.freeze({NODE_ENV:'production',HOSTNAME:m.webBind,PORT:String(m.webPort),ISUSU_PREVIEW_MODE:'1',ISUSU_INSTANCE_CODE:code,ISUSU_API_BASE:'http://'+m.apiBind+':'+m.apiPort+'/api/v1'}),
  api:Object.freeze({NODE_ENV:'production',API_BIND_HOST:m.apiBind,PORT:String(m.apiPort),ISUSU_INSTANCE_CODE:code,ISUSU_DEPLOYMENT_CLASS:m.deploymentClass}),
  database:Object.freeze({name:m.database,runtimeRole:m.runtimeRole,migrationRole:m.migrationRole}),
  requiredPrivateApiSettings:Object.freeze(['DATABASE_URL','JWT_SECRET']),
  activation:'disabled'
 });
}
