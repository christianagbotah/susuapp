import {plans,type Feature} from './catalog';
/** Pure policy for future server-side control plane. Does not grant authority, write a subscription or issue a license. */
export type SubscriptionState='pending'|'active'|'past_due'|'suspended'|'cancelled';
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
