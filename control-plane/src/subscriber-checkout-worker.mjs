// Isolated trusted worker boundary. No credentials, scheduler or public listener here.
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const one=async(query,sql,args)=>{const r=await query(sql,args);if(r.rows.length!==1)throw Error('Checkout queue unavailable');return r.rows[0].value;};
export function subscriberCheckoutQueue(query){return {
 take:i=>one(query,'SELECT take_subscriber_checkout($1::uuid) AS value',[i]),
 finish:(i,o)=>one(query,'SELECT finish_subscriber_checkout($1::uuid,$2) AS value',[i,o])
};}
export async function processSubscriberCheckout({claimId,queue,billing}){
 if(typeof claimId!=='string'||!uuid.test(claimId))throw Error('Invalid request identity');
 const job=await queue.take(claimId);if(!job)return {state:'not_available',activation:'disabled'};
 let outcome='review_required';try{if(job.claimId!==claimId||!uuid.test(job.approvalId)||!/^ISU-BIL-[A-F0-9]{24}$/.test(job.reference))throw Error('Unmatched queue identity');const result=await billing.initiate(job);if(['checkout_ready','verified_payment'].includes(result.state))outcome='processed';}catch{}
 return {state:await queue.finish(claimId,outcome),activation:'disabled'};
}
