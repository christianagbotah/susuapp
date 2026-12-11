import {workspaceManifest} from './workspace-manifest.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const caps=Object.freeze({free:1,starter:3,growth:5,professional:10,enterprise:10000});
const validId=v=>typeof v==='string'&&uuid.test(v);
// All four durable identities are supplied by the authorized caller and
// preserved for exact replay. A changed identity or occupied port rolls back
// the whole statement, including any new request and subscription proposal.
export function managedRegistration(input){
 const keys=['workspaceId','proposalId','dnsIntentId','allocationId','slug','planId','branches','releaseSha','webPort','apiPort'];
 if(!input||Array.isArray(input)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))throw Error('Exact registration input required');
 const ids=keys.slice(0,4).map(k=>input[k]);
 if(!ids.every(validId)||new Set(ids).size!==ids.length||typeof input.releaseSha!=='string'||!/^[a-f0-9]{40}$/.test(input.releaseSha)||typeof input.planId!=='string'||!Object.hasOwn(caps,input.planId)||!Number.isSafeInteger(input.branches)||input.branches<1||input.branches>caps[input.planId])throw Error('Invalid registration identity or package');
 const m=workspaceManifest({...input,hosting:'managed'});
 return Object.freeze({...input,hostname:m.hostname,hosting:'managed',activation:'disabled'});
}
// One atomic statement on the caller's dedicated, authorized connection. No
// arbitrary SQL interpolation, payment, entitlement, actual DNS or host effects.
// The caller must verify registry provenance, release acceptance, external
// host inventory and authority independently before submitting.
export async function registerManagedWorkspace(query,input){
 if(typeof query!=='function')throw Error('Dedicated registration query required');
 const m=managedRegistration(input);
 const args=[m.workspaceId,m.proposalId,m.slug,m.planId,m.branches,m.dnsIntentId,m.allocationId,m.releaseSha,m.webPort,m.apiPort];
 // Data dependencies enforce call order even when the planner inlines a CTE.
 // The VOLATILE registry functions observe earlier calls within this statement.
 const sql="WITH proposal AS MATERIALIZED (SELECT public.record_workspace_proposal($1::uuid,$2::uuid,$3::text,$4::text,$5::integer,'managed') AS id), intent AS MATERIALIZED (SELECT public.record_dns_intent($6::uuid,$1::uuid) AS id FROM proposal WHERE id=$2::uuid) SELECT public.record_workspace_allocation($7::uuid,$1::uuid,$8::text,$9::integer,$10::integer)::text AS \"allocationId\" FROM intent WHERE id=$6::uuid";
 const result=await query(sql,args);
 if(!Array.isArray(result?.rows)||result.rows.length!==1||result.rows[0]?.allocationId!==m.allocationId)throw Error('Registration result uncertain; reconcile exact identities before replay');
 return Object.freeze({scope:'managed_workspace_registration',workspaceId:m.workspaceId,proposalId:m.proposalId,dnsIntentId:m.dnsIntentId,allocationId:m.allocationId,hostname:m.hostname,releaseSha:m.releaseSha,state:'planned',activation:'disabled',installation:'not_authorized'});
}
