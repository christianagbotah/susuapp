import {workspaceManifest,assertUniqueManifests} from './workspace-manifest.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sha=/^[a-f0-9]{40}$/;
const queryText=`SELECT a.id::text AS "allocationId",a.workspace_request_id::text AS "workspaceId",w.slug,w.hosting,a.release_sha AS "releaseSha",
max(p.port) FILTER (WHERE p.service='web') AS "webPort",max(p.port) FILTER (WHERE p.service='api') AS "apiPort",
count(p.port)::integer AS "portCount",o.rehearsal_status AS "rehearsalStatus",o.verified_stages AS "verifiedStages",o.activation_allowed AS "activationAllowed"
FROM public.workspace_allocation a JOIN public.workspace_request w ON w.id=a.workspace_request_id
JOIN public.workspace_rehearsal_overview o ON o.workspace_request_id=w.id
LEFT JOIN public.workspace_port_reservation p ON p.allocation_id=a.id
WHERE a.release_sha=$1 AND ($2::uuid IS NULL OR a.id>$2::uuid) AND a.status='planned' AND w.hosting='managed'
GROUP BY a.id,w.id,o.rehearsal_status,o.verified_stages,o.activation_allowed
ORDER BY a.id LIMIT $3`;
const validStates=new Set(['rehearsal_pending','rehearsal_complete','attempt_unresolved','review_required']);
// Bounded operator discovery, never a claim or live provisioning authorization.
// Scan all planned allocations for this exact accepted release, including blocked and completed work.
export async function workspaceQueuePage(query,{releaseSha,after=null,limit=50}={}){
 if(typeof query!=='function'||!sha.test(releaseSha??'')||after!==null&&!uuid.test(after)||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid provisioning queue scope');
 const response=await query(queryText,[releaseSha,after,limit+1]);
 if(!Array.isArray(response?.rows)||response.rows.length>limit+1)throw Error('Invalid provisioning queue response');
 let previous=after;const seen=new Set(),rows=[];
 for(const row of response.rows){
  if(!row||!uuid.test(row.allocationId??'')||!uuid.test(row.workspaceId??'')||previous!==null&&row.allocationId<=previous||seen.has(row.workspaceId)||row.releaseSha!==releaseSha||row.hosting!=='managed'||row.portCount!==2||row.activationAllowed!==false||!validStates.has(row.rehearsalStatus)||!Number.isSafeInteger(row.verifiedStages)||row.verifiedStages<0||row.verifiedStages>6||(row.rehearsalStatus==='rehearsal_complete')!==(row.verifiedStages===6))throw Error('Unverified provisioning inventory');
  const manifest=workspaceManifest(row);
  previous=row.allocationId;seen.add(row.workspaceId);
  rows.push(Object.freeze({allocationId:row.allocationId,workspaceId:manifest.workspaceId,slug:manifest.slug,hostname:manifest.hostname,releaseSha:manifest.releaseSha,webPort:manifest.webPort,apiPort:manifest.apiPort,verifiedStages:row.verifiedStages,state:row.rehearsalStatus,eligibleForSyntheticRehearsal:row.rehearsalStatus==='rehearsal_pending',activation:'disabled'}));
 }
 // Verify every allocation, including the lookahead, before any worker dispatch.
 assertUniqueManifests(response.rows);
 const page=rows.slice(0,limit);
 return Object.freeze({scope:'synthetic_provisioning_inventory',releaseSha,scanned:page.length,rows:Object.freeze(page),nextAfter:rows.length>limit?page.at(-1).allocationId:null,authority:'discovery_only',activation:'disabled'});
}
