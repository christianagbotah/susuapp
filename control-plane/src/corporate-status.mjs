import {readWorkspaceOverview} from './workspace-overview.mjs';
/** Minimal aggregate-only product handoff. No customer identifiers, domains, release hashes or credentials. */
export async function corporateStatus(query,now=new Date()){
 const inventory=await readWorkspaceOverview(query,{limit:100});
 const rows=inventory.rows;
 return {version:1,product:'isusupro',observedAt:now.toISOString(),scope:'bounded_rehearsal_inventory',limit:100,requests:rows.length,managed:rows.filter(r=>r.hosting==='managed').length,clientHosted:rows.filter(r=>r.hosting==='client').length,pendingSubscriptions:rows.filter(r=>r.subscription==='pending_approval').length,needsReview:rows.filter(r=>['review_required','attempt_unresolved'].includes(r.rehearsal)).length,rehearsalComplete:rows.filter(r=>r.rehearsal==='rehearsal_complete').length,commercialActivation:'disabled'};
}
