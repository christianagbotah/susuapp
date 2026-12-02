// One due notice at a time. Trusted caller supplies verified contact/consent resolver.
// No scheduler, database credentials or production transport configured in this module.
import {renewalMessage,validateRenewalEvidence} from './subscription-renewal.mjs';
const one=async(q,sql,args)=>{const r=await q(sql,args);if(r.rows.length!==1)throw Error('Renewal evidence unavailable');return r.rows[0].value;};
export function renewalNoticeStore(query){return {
 read:(p)=>one(query,"SELECT subscription_renewal_snapshot($1::uuid,(clock_timestamp() AT TIME ZONE 'UTC')::date) AS value",[p]),
 claim:(p,e,s,c)=>one(query,'SELECT claim_subscription_renewal_notice($1::uuid,$2::date,$3,$4) AS value',[p,e,s,c]),
 finish:(p,e,s,c,o)=>one(query,'SELECT finish_subscription_renewal_notice($1::uuid,$2::date,$3,$4,$5) AS value',[p,e,s,c,o])
};}
export async function dispatchDueRenewal({proposalId,channel,store,resolveContact,sendSms,sendEmail,expected=null}){
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(proposalId)||!['sms','email'].includes(channel))throw Error('Invalid reminder identity');
 const raw=await store.read(proposalId);if(raw==null)return {state:'not_due'};const due=validateRenewalEvidence(raw);if(expected&&(due.expiresOn!==expected.expiresOn||due.reminder!==expected.reminder))return {state:'superseded'};if(!due.reminder)return {state:'not_due'};
 const args=[proposalId,due.expiresOn,due.reminder,channel];
 const resolve=async()=>{const c=await resolveContact(proposalId,channel);if(!c||c.proposalId!==proposalId||c.channel!==channel||c.verified!==true||c.consent!==true||typeof c.destination!=='string'||c.destination.length>254||/[\x00-\x1f\x7f]/.test(c.destination)||(channel==='sms'?!/^233\d{9}$/.test(c.destination):!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.destination))))return null;return c.destination;};
 const destination=await resolve();if(!destination)return {state:'contact_not_authorized'};
 const claim=await store.claim(...args);if(claim!=='new_claim'){if(!['not_due','claimed','provider_accepted','review_required','superseded'].includes(claim))throw Error('Unknown renewal claim state');return {state:claim,replayed:true};}
 // Recheck paid coverage and contact consent immediately before dispatch; no uncertain retry.
 let outcome='review_required';try{const latestRaw=await store.read(proposalId),latest=latestRaw==null?null:validateRenewalEvidence(latestRaw);if(!latest||latest.expiresOn!==due.expiresOn||latest.graceEndsOn!==due.graceEndsOn||latest.reminder!==due.reminder||latest.state!==due.state||await resolve()!==destination)outcome='superseded';else{const body=renewalMessage(latest,channel);const result=channel==='sms'?await sendSms(destination,body):await sendEmail({recipient:destination,subject:'iSusuPro subscription renewal',body});if(result?.accepted===true)outcome='provider_accepted';}}catch{}
 const finished=await store.finish(...args,outcome);if(finished!==outcome)throw Error('Renewal outcome not confirmed; independent review required');return {state:finished};
}

// Bounded keyset discovery for an authorized future scheduler. No credential, transport or timer setup.
const proposalPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const duePageSql=`WITH page AS MATERIALIZED (
 SELECT proposal_id FROM public.subscriber_account
 WHERE revoked_at IS NULL AND ($1::uuid IS NULL OR proposal_id>$1::uuid)
 ORDER BY proposal_id LIMIT $2::integer
), evidence AS MATERIALIZED (
 SELECT p.proposal_id,public.subscription_renewal_snapshot(p.proposal_id,(clock_timestamp() AT TIME ZONE 'UTC')::date) AS value FROM page p
)
SELECT proposal_id::text AS "proposalId",value AS evidence,
 ARRAY(SELECT ch FROM (VALUES ('sms'),('email')) c(ch)
 WHERE value->>'reminder' IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM public.subscription_renewal_notice n WHERE n.proposal_id=evidence.proposal_id AND n.expires_on=(value->>'expiresOn')::date AND n.stage=value->>'reminder' AND n.channel=c.ch
 ) ORDER BY ch) AS channels FROM evidence ORDER BY proposal_id`;
export async function renewalCandidatePage(query,{after=null,limit=50}={}){
 if(typeof query!=='function'||after!==null&&(typeof after!=='string'||!proposalPattern.test(after))||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid renewal scan request');
 const r=await query(duePageSql,[after,limit]);if(!Array.isArray(r?.rows)||r.rows.length>limit)throw Error('Incomplete renewal candidate evidence');
 let prior=after;const candidates=[];for(const x of r.rows){if(!x||typeof x.proposalId!=='string'||!proposalPattern.test(x.proposalId)||prior!==null&&x.proposalId<=prior||!Array.isArray(x.channels)||x.channels.length>2||new Set(x.channels).size!==x.channels.length||x.channels.some(c=>!['sms','email'].includes(c)))throw Error('Invalid renewal candidate row');prior=x.proposalId;const e=validateRenewalEvidence(x.evidence);if(x.channels.length&&!e.reminder)throw Error('Unexpected due channels');for(const channel of x.channels)candidates.push({proposalId:x.proposalId,channel,expiresOn:e.expiresOn,reminder:e.reminder});}
 return {candidates,nextAfter:r.rows.length===limit?prior:null,scanned:r.rows.length};
}
/** Process one bounded page only; unknown durable outcome stops the run, not a transport retry. */
export async function runRenewalPage({query,after=null,limit=50,store,resolveContact,sendSms,sendEmail}){
 const page=await renewalCandidatePage(query,{after,limit});const counts={provider_accepted:0,review_required:0,superseded:0,not_due:0,claimed:0,contact_not_authorized:0};
 for(const c of page.candidates){const fresh=await store.read(c.proposalId);if(fresh==null){counts.not_due++;continue;}const e=validateRenewalEvidence(fresh);if(e.expiresOn!==c.expiresOn||e.reminder!==c.reminder){counts.superseded++;continue;}const result=await dispatchDueRenewal({proposalId:c.proposalId,channel:c.channel,store,resolveContact,sendSms,sendEmail,expected:c});if(!Object.hasOwn(counts,result.state))throw Error('Unconfirmed renewal outcome');counts[result.state]++;}
 return {scanned:page.scanned,candidates:page.candidates.length,counts,nextAfter:page.nextAfter,activation:'not_granted'};
}
