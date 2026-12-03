import {plans,type Feature} from './catalog';
import {privateTrialAccess,type VerifiedTrial,type TrialContext} from './trial-lifecycle';
/** Pure policy for future server-side control plane. Does not grant authority, write a subscription or issue a license. */
export type SubscriptionState='pending'|'trial'|'trial_expired'|'active'|'past_due'|'suspended'|'cancelled';
export type WorkspaceState='requested'|'approved'|'provisioning'|'verification_required'|'ready'|'failed';
export type Acceptance={subscription:SubscriptionState;workspace:WorkspaceState;planId:string;branchCount:number;commercialSecurity:boolean;isolatedDatabase:boolean;verifiedAdmin:boolean;regulatoryAcceptance:boolean};
export function workspaceEligibility(s:Acceptance){
 const plan=plans.find(p=>p.id===s.planId);
 const reasons:string[]=[];
 if(!plan)reasons.push('UNKNOWN_PACKAGE');
 if(s.subscription!=='active')reasons.push('SUBSCRIPTION_NOT_ACTIVE');
 if(s.workspace!=='ready')reasons.push('WORKSPACE_NOT_READY');
 if(!Number.isSafeInteger(s.branchCount)||s.branchCount<1||s.branchCount>10000||plan&&plan.branches!==null&&s.branchCount>plan.branches)reasons.push('BRANCH_LIMIT');
 for(const [key,ok] of [['COMMERCIAL_SECURITY',s.commercialSecurity],['DATABASE_ISOLATION',s.isolatedDatabase],['ADMIN_VERIFICATION',s.verifiedAdmin],['REGULATORY_ACCEPTANCE',s.regulatoryAcceptance]] as const)if(ok!==true)reasons.push(key+'_REQUIRED');
 return {eligible:reasons.length===0,reasons,features:reasons.length===0&&plan?[...plan.features]:[] as Feature[],authority:'policy_evaluation_only' as const};
}
/** No offline settlement, approval or posting even for the highest package. */
export function offlinePolicy(operation:string){
 return operation==='capture_pending_receipt'?{mode:'pending_server_validation' as const,settled:false}:{mode:'online_required' as const,settled:false};
}

/** Future server-side operational policy; billing alone never grants workspace access. */
export function workspaceOperationalAccess(s:Acceptance, renewal:'pending'|'free_plan'|'active'|'grace'|'suspended'){
 const base=workspaceEligibility({...s,subscription:'active'});
 const consistent=(renewal==='active'&&s.subscription==='active')||(renewal==='free_plan'&&s.planId==='free'&&s.subscription==='active')||(renewal==='grace'&&s.subscription==='past_due')||(renewal==='suspended'&&(s.subscription==='past_due'||s.subscription==='suspended'));
 const access=!base.eligible||!consistent?'not_authorized':renewal==='suspended'?'read_only_and_renewal':'normal';
 return {access,features:access==='normal'?base.features:[] as Feature[],reasons:[...base.reasons,...(!consistent?['SUBSCRIPTION_STATE_MISMATCH']:[])],authority:'policy_evaluation_only' as const};
}

/** Trial path is deliberately separate from legacy paid/free/grace policies.
 * All independent workspace acceptance checks still apply. */
export function workspaceTrialOperationalAccess(s:Acceptance,trial:VerifiedTrial|undefined,ctx:TrialContext) {
 const result=privateTrialAccess(trial,ctx);
 const ready=s.workspace==='ready'&&s.commercialSecurity===true&&s.isolatedDatabase===true&&s.verifiedAdmin===true&&s.regulatoryAcceptance===true;
 const consistent=!!trial&&trial.package===s.planId&&((s.subscription==='trial'&&result.access==='normal')||
   ((s.subscription==='trial'||s.subscription==='trial_expired')&&result.access==='billing_only'));
 // Expired owners must still be able to pay even if trial usage exceeds
 // the selected paid package's limits. Never delete existing branch data.
 const capacity=!!trial&&Number.isSafeInteger(s.branchCount)&&s.branchCount>=1&&s.branchCount<=trial.branches;
 if(!ready||!consistent||(!capacity&&result.access!=='billing_only'))return {
   access:'not_authorized' as const,allowed:false,status:403,features:[] as Feature[],authority:'policy_evaluation_only' as const};
 return result;
}
