import {randomUUID,createHash} from 'node:crypto';
const stages=Object.freeze(['release','database','services','routing','dns','https']);
const result=(completed,state,stage=null)=>({purpose:'synthetic_rehearsal',completed,state,stage,activation:'disabled'});
/** Inject only synthetic fixtures. No runtime credentials or provider clients; durable store must enforce one claim per stage. */
export async function runProvisioningRehearsal({allocationId,store,fixtures}){
 if(typeof allocationId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(allocationId)||!store||typeof store.claim!=='function'||typeof store.finish!=='function'||!fixtures||stages.some(s=>typeof fixtures[s]!=='function'))throw new Error('Invalid rehearsal configuration');
 const completed=[];
 for(const [index,stage] of stages.entries()){
  const attemptId=randomUUID();let claim;
  try{claim=await store.claim({attemptId,allocationId,stage:index+1});}catch{return result(completed,'review_required',stage);}
  if(claim==='verified_fixture'){completed.push(stage);continue;}
  if(claim!=='claimed')return result(completed,'review_required',stage);
  let outcome='review_required';
  try{const observed=await fixtures[stage]({allocationId,stage,attemptId});if(observed?.purpose==='synthetic_rehearsal'&&observed?.verified===true&&observed?.allocationId===allocationId&&observed?.stage===stage)outcome='verified_fixture';}catch{/* Ambiguous fixture result is not retried. */}
  const evidenceSha=createHash('sha256').update(JSON.stringify({allocationId,stage,attemptId,outcome,purpose:'synthetic_rehearsal'})).digest('hex');
  try{if(await store.finish({attemptId,outcome,evidenceSha})!==outcome)return result(completed,'review_required',stage);}catch{return result(completed,'review_required',stage);}
  if(outcome!=='verified_fixture')return result(completed,'review_required',stage);
  completed.push(stage);
 }
 return result(completed,'rehearsal_complete');
}
/** Parameterized PostgreSQL adapter, for authorized synthetic control-plane rehearsal only. */
export function rehearsalStore(query){
 if(typeof query!=='function')throw new Error('Authorized database query required');
 async function call(sql,args){const r=await query(sql,args);if(r?.rows?.length!==1||typeof r.rows[0].state!=='string')throw new Error('Rehearsal state unverified');return r.rows[0].state;}
 return {claim:({attemptId,allocationId,stage})=>call('SELECT claim_workspace_rehearsal_step($1::uuid,$2::uuid,$3::integer) AS state',[attemptId,allocationId,stage]),finish:({attemptId,outcome,evidenceSha})=>call('SELECT finish_workspace_rehearsal_step($1::uuid,$2::text,$3::text) AS state',[attemptId,outcome,evidenceSha])};
}
