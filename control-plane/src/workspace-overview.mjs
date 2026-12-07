const plans=new Set(['free','starter','growth','professional','enterprise']);
const statuses=new Set(['allocation_pending','review_required','attempt_unresolved','rehearsal_complete','rehearsal_pending']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Private operator query adapter; caller must authenticate and use a dedicated reporting role. */
export async function readWorkspaceOverview(query,{limit=50}={}){
 if(typeof query!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Invalid overview request');
 const data=await query('SELECT workspace_request_id,slug,plan_id,hosting,requested_branches,subscription_status,hostname,release_sha,verified_stages,rehearsal_status,activation_allowed FROM workspace_rehearsal_overview ORDER BY created_at DESC,workspace_request_id DESC LIMIT $1::integer',[limit]);
 if(!Array.isArray(data?.rows)||data.rows.length>limit)throw new Error('Overview unavailable');
 const seenIds=new Set(),seenSlugs=new Set(),seenHosts=new Set();
 const rows=data.rows.map(r=>{
  if(!r||!uuid.test(r.workspace_request_id)||typeof r.slug!=='string'||!/^[a-z][a-z0-9-]{1,21}[a-z0-9]$/.test(r.slug)||!plans.has(r.plan_id)||!['managed','client'].includes(r.hosting)||!Number.isSafeInteger(r.requested_branches)||r.requested_branches<1||r.requested_branches>10000||!['not_requested','pending_approval'].includes(r.subscription_status)||!(r.hostname===null||(r.hosting==='managed'&&r.hostname===`${r.slug}-isusu.lightworldtech.com`))||!(r.release_sha===null||/^[a-f0-9]{40}$/.test(r.release_sha))||!Number.isInteger(r.verified_stages)||r.verified_stages<0||r.verified_stages>6||!statuses.has(r.rehearsal_status)||r.activation_allowed!==false)throw new Error('Overview row unverified');
  if(seenIds.has(r.workspace_request_id)||seenSlugs.has(r.slug)||r.hostname!==null&&seenHosts.has(r.hostname))throw Error('Duplicate workspace identity');
  seenIds.add(r.workspace_request_id);seenSlugs.add(r.slug);if(r.hostname!==null)seenHosts.add(r.hostname);
  const allocated=r.release_sha!==null;
  if(r.hostname!==null&&r.subscription_status!=='pending_approval'||allocated&&(r.hostname===null||r.hosting!=='managed')||!allocated&&(r.verified_stages!==0||r.rehearsal_status!=='allocation_pending')||allocated&&r.rehearsal_status==='allocation_pending'||(r.rehearsal_status==='rehearsal_complete')!==(r.verified_stages===6))throw Error('Inconsistent provisioning evidence');
  return {id:r.workspace_request_id,slug:r.slug,plan:r.plan_id,hosting:r.hosting,branches:r.requested_branches,subscription:r.subscription_status,hostname:r.hostname,release:r.release_sha,verifiedStages:r.verified_stages,rehearsal:r.rehearsal_status,activation:'disabled'};
 });
 return {scope:'private_synthetic_control_plane',rows,limit,activation:'disabled'};
}
