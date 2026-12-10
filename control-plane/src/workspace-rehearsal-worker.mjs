import {workspaceQueuePage} from './workspace-queue.mjs';
import {runProvisioningRehearsal,rehearsalStore} from './provisioning-rehearsal.mjs';
import {workspaceManifest} from './workspace-manifest.mjs';
const stages=['release','database','services','routing','dns','https'];
// One bounded page per call. The caller must supply a disposable fixture database
// and fixture adapters. This is deliberately not a live deployment worker.
export async function runWorkspaceRehearsalPage({query,releaseSha,after=null,limit=10,fixtures,purpose}={}){
 if(purpose!=='synthetic_rehearsal'||typeof query!=='function'||!fixtures||stages.some(s=>typeof fixtures[s]!=='function')||!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error('Disposable provisioning rehearsal required');
 const page=await workspaceQueuePage(query,{releaseSha,after,limit});
 const store=rehearsalStore(query),results=[];
 for(const row of page.rows){
  if(!row.eligibleForSyntheticRehearsal){results.push(Object.freeze({allocationId:row.allocationId,state:row.state,attempted:false,activation:'disabled'}));continue;}
  const manifest=workspaceManifest({...row,hosting:'managed'});
  const scoped=Object.fromEntries(stages.map(stage=>[stage,async input=>{
   const evidence=await fixtures[stage](Object.freeze({...input,manifest}));
   if(evidence?.workspaceId!==manifest.workspaceId||evidence?.releaseSha!==manifest.releaseSha||evidence?.attemptId!==input.attemptId)throw Error('Fixture evidence identity mismatch');
   return evidence;
  }]));
  const result=await runProvisioningRehearsal({allocationId:row.allocationId,store,fixtures:scoped});
  results.push(Object.freeze({allocationId:row.allocationId,state:result.state,attempted:true,stage:result.stage,completed:Object.freeze([...result.completed]),activation:'disabled'}));
  // Stop on uncertainty; subsequent allocations remain untouched, including
  // the lookahead page. The cursor must never skip unprocessed allocations.
  if(result.state!=='rehearsal_complete')return Object.freeze({scope:'synthetic_provisioning_worker',releaseSha,results:Object.freeze(results),state:'review_required',nextAfter:null,blockedAllocationId:row.allocationId,activation:'disabled'});
 }
 return Object.freeze({scope:'synthetic_provisioning_worker',releaseSha,results:Object.freeze(results),state:'page_complete',nextAfter:page.nextAfter,activation:'disabled'});
}
