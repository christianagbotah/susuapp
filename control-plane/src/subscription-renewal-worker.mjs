// One due notice at a time. Trusted caller supplies verified contact/consent resolver.
// No scheduler, database credentials or production transport configured in this module.
import {renewalMessage} from './subscription-renewal.mjs';
const one=async(q,sql,args)=>{const r=await q(sql,args);if(r.rows.length!==1)throw Error('Renewal evidence unavailable');return r.rows[0].value;};
export function renewalNoticeStore(query){return {
 read:(p)=>one(query,"SELECT subscription_renewal_snapshot($1::uuid,(clock_timestamp() AT TIME ZONE 'UTC')::date) AS value",[p]),
 claim:(p,e,s,c)=>one(query,'SELECT claim_subscription_renewal_notice($1::uuid,$2::date,$3,$4) AS value',[p,e,s,c]),
 finish:(p,e,s,c,o)=>one(query,'SELECT finish_subscription_renewal_notice($1::uuid,$2::date,$3,$4,$5) AS value',[p,e,s,c,o])
};}
export async function dispatchDueRenewal({proposalId,channel,store,resolveContact,sendSms,sendEmail}){
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(proposalId)||!['sms','email'].includes(channel))throw Error('Invalid reminder identity');
 const due=await store.read(proposalId);if(!due?.reminder||due.activation!=='not_granted')return {state:'not_due'};
 const args=[proposalId,due.expiresOn,due.reminder,channel];
 const resolve=async()=>{const c=await resolveContact(proposalId,channel);if(!c||c.proposalId!==proposalId||c.channel!==channel||c.verified!==true||c.consent!==true||typeof c.destination!=='string'||(channel==='sms'?!/^233\d{9}$/.test(c.destination):!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.destination))))return null;return c.destination;};
 const destination=await resolve();if(!destination)return {state:'contact_not_authorized'};
 const claim=await store.claim(...args);if(claim!=='new_claim')return {state:claim,replayed:true};
 // Recheck paid coverage and contact consent immediately before dispatch; no uncertain retry.
 let outcome='review_required';try{const latest=await store.read(proposalId);if(!latest||latest.expiresOn!==due.expiresOn||latest.reminder!==due.reminder||latest.state!==due.state||await resolve()!==destination)outcome='superseded';else{const body=renewalMessage(latest,channel);const result=channel==='sms'?await sendSms(destination,body):await sendEmail({recipient:destination,subject:'iSusuPro subscription renewal',body});if(result?.accepted===true)outcome='provider_accepted';}}catch{}
 return {state:await store.finish(...args,outcome)};
}
