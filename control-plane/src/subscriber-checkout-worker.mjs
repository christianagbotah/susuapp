// Isolated trusted worker boundary. No credentials, scheduler or public listener here.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const one=async(query,sql,args)=>{const r=await query(sql,args);if(!Array.isArray(r?.rows)||r.rows.length!==1||!r.rows[0]||!Object.hasOwn(r.rows[0],'value'))throw Error('Checkout queue unavailable');return r.rows[0].value;};
export function subscriberCheckoutQueue(query){return {
 take:i=>one(query,'SELECT take_subscriber_checkout($1::uuid) AS value',[i]),
 finish:(i,o)=>one(query,'SELECT finish_subscriber_checkout($1::uuid,$2) AS value',[i,o])
};}
export async function processSubscriberCheckout({claimId,queue,billing}){
 if(typeof claimId!=='string'||!uuid.test(claimId))throw Error('Invalid request identity');
 const job=await queue.take(claimId);if(job===null)return {state:'not_available',activation:'disabled'};
 let outcome='review_required';try{if(!job||typeof job!=='object'||job.claimId!==claimId||typeof job.approvalId!=='string'||!uuid.test(job.approvalId)||typeof job.reference!=='string'||!/^ISU-BIL-[A-F0-9]{24}$/.test(job.reference))throw Error('Unmatched queue identity');const result=await billing.initiate({claimId:job.claimId,approvalId:job.approvalId,reference:job.reference});if(result?.activation==='disabled'&&['checkout_ready','verified_payment'].includes(result.state))outcome='processed';}catch{}
 const recorded=await queue.finish(claimId,outcome);if(recorded!==outcome)throw Error('Checkout completion not confirmed; independent review required');return {state:recorded,activation:'disabled'};
}
