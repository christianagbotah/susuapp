// Ghana calendar-day policy, independent of entitlement authorization.
const DAY=86400000;
export const GRACE_DAYS=7;
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error('Invalid calendar date');const t=Date.parse(v+'T00:00:00Z');if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==v||v<'2026-11-01'||v>'2101-02-01')throw Error('Invalid calendar date');return t;};
const iso=t=>new Date(t).toISOString().slice(0,10);
const stages=[[-14,'before_14'],[-7,'before_7'],[-3,'before_3'],[-1,'before_1'],[0,'expired'],[3,'grace_3'],[6,'grace_6'],[7,'suspended']];
export function renewalPolicy({today,paidPeriods,eligible=false,planId}){
 const now=date(today);if(!Array.isArray(paidPeriods)||paidPeriods.length>1000||typeof eligible!=='boolean'||!['free','starter','growth','professional','enterprise'].includes(planId))throw Error('Invalid renewal evidence');
 const periods=paidPeriods.map(p=>{const start=date(p.start),end=date(p.end);const n=new Date(start);if(n.getUTCDate()!==1)throw Error('Invalid paid month');n.setUTCMonth(n.getUTCMonth()+1);if(n.getTime()!==end)throw Error('Invalid paid period');return {start,end};}).sort((a,b)=>a.start-b.start);
 for(let i=1;i<periods.length;i++)if(periods[i].start<periods[i-1].end)throw Error('Overlapping paid periods');
 let expiry=null;const current=periods.findIndex(p=>p.start<=now&&now<p.end);
 if(current>=0){expiry=periods[current].end;for(let i=current+1;i<periods.length&&periods[i].start===expiry;i++)expiry=periods[i].end;}
 else for(const p of periods)if(p.end<=now)expiry=p.end;
 if(planId==='free')return {state:'free_plan',access:eligible?'normal':'not_authorized',expiresOn:null,graceEndsOn:null,reminder:null,activation:'not_granted'};
 if(expiry===null)return {state:'pending',access:'renewal_only',expiresOn:null,graceEndsOn:null,reminder:null,activation:'not_granted'};
 const delta=(now-expiry)/DAY,state=delta<0?'active':delta<GRACE_DAYS?'grace':'suspended';
 const stage=stages.filter(([day])=>delta>=day).at(-1);
 return {state,access:!eligible?'not_authorized':state==='suspended'?'read_only_and_renewal':'normal',expiresOn:iso(expiry),graceEndsOn:iso(expiry+GRACE_DAYS*DAY),reminder:stage?stage[1]:null,activation:'not_granted'};
}
/** Validate stored billing status before displaying it; never grant workspace access. */
export function validateRenewalEvidence(r){
 if(!r||r.activation!=='not_granted'||!['free_plan','pending','active','grace','suspended'].includes(r.state))throw Error('Invalid renewal evidence');
 if(r.state==='free_plan'||r.state==='pending'){
  if(r.expiresOn!==null||r.graceEndsOn!==null||r.reminder!==null)throw Error('Unexpected expiry or reminder');
 }else{
  const expiry=date(r.expiresOn),grace=date(r.graceEndsOn);if(new Date(expiry).getUTCDate()!==1||grace!==expiry+GRACE_DAYS*DAY)throw Error('Invalid renewal boundary');
  const allowed={active:[null,'before_14','before_7','before_3','before_1'],grace:['expired','grace_3','grace_6'],suspended:['suspended']};
  if(!allowed[r.state].includes(r.reminder))throw Error('Inconsistent renewal stage');
 }
 return {state:r.state,expiresOn:r.expiresOn,graceEndsOn:r.graceEndsOn,reminder:r.reminder,activation:'not_granted'};
}
export function validateRenewalSnapshot(r,planId){
 const v=validateRenewalEvidence(r);if(!['free','starter','growth','professional','enterprise'].includes(planId)||(planId==='free')!==(v.state==='free_plan'))throw Error('Invalid renewal plan evidence');return v;
}
export function renewalMessage(evidence,channel){
 const {state,expiresOn,graceEndsOn,reminder}=validateRenewalEvidence(evidence);
 if(!['sms','email'].includes(channel)||!stages.some(([,s])=>s===reminder)||!['active','grace','suspended'].includes(state))throw Error('Invalid reminder');
 const prefix='iSusuPro: ';
 if(state==='active')return prefix+'Your subscription expires on '+expiresOn+'. Please renew through your subscription account to avoid interruption.';
 if(state==='grace')return prefix+'Your subscription expired on '+expiresOn+'. Please renew before '+graceEndsOn+' (Ghana time) to avoid restricted access.';
 return prefix+'Your subscription grace period ended on '+graceEndsOn+'. Renew through your subscription account to restore eligible access. Your records are retained.';
}
