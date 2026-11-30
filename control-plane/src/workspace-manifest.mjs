import {managedHostname} from './dns-policy.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sha=/^[a-f0-9]{40}$/;
/** Derive a dedicated deployment plan from a trusted registry row; no side effects. */
export function workspaceManifest({workspaceId,slug,hosting,releaseSha,webPort,apiPort}){
 if(!uuid.test(workspaceId)||hosting!=='managed'||!sha.test(releaseSha))throw new Error('Invalid deployment identity');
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
