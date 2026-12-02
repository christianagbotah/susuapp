// One due notice at a time. Trusted caller supplies verified contact/consent resolver.
// No scheduler, database credentials or production transport configured in this module.
import {renewalMessage,validateRenewalEvidence} from './subscription-renewal.mjs';
const one=async(q,sql,args)=>{const r=await q(sql,args);if(r.rows.length!==1)throw Error('Renewal evidence unavailable');return r.rows[0].value;};
export function renewalNoticeStore(query){return {
 read:(p)=>one(query,"SELECT subscription_renewal_snapshot($1::uuid,(clock_timestamp() AT TIME ZONE 'UTC')::date) AS value",[p]),
 claim:(p,e,s,c)=>one(query,'SELECT claim_subscription_renewal_notice($1::uuid,$2::date,$3,$4) AS value',[p,e,s,c]),
 finish:(p,e,s,c,o)=>one(query,'SELECT finish_subscription_renewal_notice($1::uuid,$2::date,$3,$4,$5) AS value',[p,e,s,c,o])
};}
export async function dispatchDueRenewal({proposalId,channel,store,resolveContact,sendSms,sendEmail}){
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(proposalId)||!['sms','email'].includes(channel))throw Error('Invalid reminder identity');
 const raw=await store.read(proposalId);if(raw==null)return {state:'not_due'};const due=validateRenewalEvidence(raw);if(!due.reminder)return {state:'not_due'};
 const args=[proposalId,due.expiresOn,due.reminder,channel];
 const resolve=async()=>{const c=await resolveContact(proposalId,channel);if(!c||c.proposalId!==proposalId||c.channel!==channel||c.verified!==true||c.consent!==true||typeof c.destination!=='string'||c.destination.length>254||/[\x00-\x1f\x7f]/.test(c.destination)||(channel==='sms'?!/^233\d{9}$/.test(c.destination):!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.destination))))return null;return c.destination;};
 const destination=await resolve();if(!destination)return {state:'contact_not_authorized'};
 const claim=await store.claim(...args);if(claim!=='new_claim'){if(!['not_due','claimed','provider_accepted','review_required','superseded'].includes(claim))throw Error('Unknown renewal claim state');return {state:claim,replayed:true};}
 // Recheck paid coverage and contact consent immediately before dispatch; no uncertain retry.
 let outcome='review_required';try{const latestRaw=await store.read(proposalId),latest=latestRaw==null?null:validateRenewalEvidence(latestRaw);if(!latest||latest.expiresOn!==due.expiresOn||latest.graceEndsOn!==due.graceEndsOn||latest.reminder!==due.reminder||latest.state!==due.state||await resolve()!==destination)outcome='superseded';else{const body=renewalMessage(latest,channel);const result=channel==='sms'?await sendSms(destination,body):await sendEmail({recipient:destination,subject:'iSusuPro subscription renewal',body});if(result?.accepted===true)outcome='provider_accepted';}}catch{}
 const finished=await store.finish(...args,outcome);if(finished!==outcome)throw Error('Renewal outcome not confirmed; independent review required');return {state:finished};
}
