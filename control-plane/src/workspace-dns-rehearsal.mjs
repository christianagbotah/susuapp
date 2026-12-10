import {randomUUID,createHash} from 'node:crypto';
import {managedHostname} from './dns-policy.mjs';
import {cloudflareReader} from './cloudflare-reader.mjs';
const origin='isusu-origin.lightworldtech.com',uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[a-f0-9]{12}$/;
const recordId=/^fixture-[a-zA-Z0-9_-]{1,100}$/;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const one=async(query,sql,args)=>{const r=await query(sql,args);if(r?.rows?.length!==1)throw Error('DNS fixture evidence unavailable');return r.rows[0];};
const projection=(state,replayed=false)=>({scope:'synthetic_dns_rehearsal',state,replayed,activation:'disabled'});
// This adapter accepts only an explicitly supplied fixture transport and hardcoded
// non-credential values; it is not an installer or a live Cloudflare worker.
export async function runDnsRehearsal({query,allocationId,workspaceId,slug,fixtureTransport}){
 if(typeof query!=='function'||typeof fixtureTransport!=='function'||fixtureTransport===globalThis.fetch||!uuid.test(allocationId)||!uuid.test(workspaceId))throw Error('Synthetic DNS fixture required');
 const name=managedHostname(slug);
 const snapshot=async()=>{const r=await one(query,'SELECT a.id, n.workspace_request_id::text AS workspace, n.hostname, n.origin, c.id::text AS claim, c.terms_sha, c.operation,c.existing_record_id,r.outcome,r.record_id FROM workspace_allocation a JOIN workspace_dns_intent n USING(workspace_request_id) LEFT JOIN workspace_dns_rehearsal_claim c ON c.allocation_id=a.id LEFT JOIN workspace_dns_rehearsal_receipt r ON r.claim_id=c.id WHERE a.id=$1::uuid',[allocationId]);if(r.workspace!==workspaceId||r.hostname!==name||r.origin!==origin)throw Error('DNS fixture allocation mismatch');return r;};
 const reader=cloudflareReader({token:'fixture_dns_token_not_a_real_secret',zoneId:'a'.repeat(32),transport:fixtureTransport});
 let row=await snapshot();
 // A prior claim is never re-dispatched. Recovery only performs an exact read.
 if(row.claim){
  if(row.outcome)return projection(row.outcome,true);
  try{
   const status=await reader.inspectWorkspace({slug,workspaceId});
   // inspectWorkspace intentionally omits the provider record ID. Do not
   // manufacture a receipt from a summary; leave uncertain outcomes unresolved.
   if(status.decision==='already_matches')return projection('owned_record_requires_reconciliation',true);
  }catch{/* Unavailable evidence must not authorize retry. */}
  return projection('attempt_unresolved',true);
 }
 let claimed=null;
 let result;
 try{result=await reader.createAfterClaim({slug,workspaceId,claimAttempt:async terms=>{
  if(terms.workspaceId!==workspaceId||terms.name!==name||terms.origin!==origin||terms.existingRecordId!==null&&!recordId.test(terms.existingRecordId))throw Error('Fixture identity mismatch');
  const id=randomUUID();
  const {state}=await one(query,'SELECT claim_workspace_dns_fixture($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8) AS state',[id,allocationId,workspaceId,name,origin,terms.operation,terms.existingRecordId,terms.termsSha]);
  if(state!=='claimed')return {decision:'denied'};
  claimed={id,termsSha:terms.termsSha};
  return {decision:'claimed',attemptId:id,workspaceId,hostname:name,origin,operation:terms.operation,existingRecordId:terms.existingRecordId,termsSha:terms.termsSha};
 }});}catch{return projection('review_required');}
 if(!claimed)return projection('review_required');
 const verified=result?.state==='verified_record'&&recordId.test(result.recordId??'');
 const outcome=verified?'verified_fixture':'review_required',id=verified?result.recordId:null;
 try{const {state}=await one(query,'SELECT finish_workspace_dns_fixture($1::uuid,$2,$3,$4,$5) AS state',[claimed.id,claimed.termsSha,outcome,id,digest({claimId:claimed.id,termsSha:claimed.termsSha,outcome,recordId:id})]);if(state!==outcome)throw Error();}catch{return projection('attempt_unresolved');}
 return projection(outcome);
}
