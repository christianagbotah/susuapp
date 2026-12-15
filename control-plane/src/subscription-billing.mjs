// Server-side orchestration only. No public route or live grants are enabled.
import {onlineDiagnostic} from './subscription-hubtel-online.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ref=/^ISU-BIL-[A-F0-9]{24}$/;
const id=/^[A-Za-z0-9_-]{1,128}$/;
const one=async(query,sql,args)=>{const {rows}=await query(sql,args);if(rows.length!==1)throw Error('Billing evidence unavailable');return rows[0];};
// Only a trusted, separately authorized server worker may supply the query connection.
// The immutable quote price is read from the persisted claim, never from the browser.
export function billingStore(query){
 return {
  claim:async(i,a,r)=>(await one(query,'SELECT claim_approved_collection($1::uuid,$2::uuid,$3) AS state',[i,a,r])).state,
  read:async(i)=>one(query,'SELECT id,reference,amount_p,state,checkout_id,created_at,transaction_id,gross_p,fee_p,net_p,payment_method,verified_at FROM subscription_collection_claim WHERE id=$1::uuid',[i]),
  checkout:async(i,session)=>(await one(query,'SELECT record_collection_checkout($1::uuid,$2) AS state',[i,session])).state,
  review:async(i)=>(await one(query,'SELECT record_collection_review($1::uuid) AS state',[i])).state,
  paid:async(i,p)=>(await one(query,'SELECT record_collection_payment($1::uuid,$2,$3,$4,$5,$6,$7,$8) AS state',[i,p.reference,p.transactionId,p.amountP,p.grossP,p.feeP,p.netP,p.paymentMethod])).state
 };
}
function exactSettlement(c,p=null){
 const method=c.payment_method;
 const valid=c.state==='verified_payment'&&typeof c.transaction_id==='string'&&id.test(c.transaction_id)&&!c.transaction_id.startsWith('fixture-')&&
 [c.gross_p,c.fee_p,c.net_p].every(Number.isSafeInteger)&&c.gross_p>0&&c.fee_p>=0&&c.net_p>=0&&c.gross_p===c.fee_p+c.net_p&&
 (c.gross_p===c.amount_p||(c.net_p===c.amount_p&&c.fee_p>0))&&typeof method==='string'&&/^[A-Za-z0-9 _-]{1,40}$/.test(method)&&
 Number.isFinite(Date.parse(c.verified_at))&&Number.isFinite(Date.parse(c.created_at))&&Date.parse(c.verified_at)>=Date.parse(c.created_at);
 return valid&&(!p||(c.reference===p.reference&&c.amount_p===p.amountP&&c.transaction_id===p.transactionId&&c.gross_p===p.grossP&&c.fee_p===p.feeP&&c.net_p===p.netP&&method===p.paymentMethod));
}
export function commercialBilling({store,provider,clock=Date.now}){
 const read=async(i)=>{if(!uuid.test(i))throw Error('Invalid collection identity');const c=await store.read(i);if(c.id!==i||!ref.test(c.reference)||!Number.isSafeInteger(c.amount_p)||c.amount_p<=0||c.amount_p>3000000||!['claimed','checkout_ready','review_required','verified_payment'].includes(c.state)||(c.state==='verified_payment'&&!exactSettlement(c)))throw Error('Invalid stored collection identity');return c;};
 return {
  async initiate({claimId,approvalId,reference}){if(!uuid.test(claimId)||!uuid.test(approvalId)||!ref.test(reference))throw Error('Invalid collection identity');const state=await store.claim(claimId,approvalId,reference);const c=await read(claimId);if(c.reference!==reference)throw Error('Reference conflict');if(state!=='new_claim'){if(!['claimed','checkout_ready','review_required','verified_payment'].includes(state)||!['claimed','checkout_ready','review_required','verified_payment'].includes(c.state))throw Error('Unconfirmed billing claim');return {state:c.state,replayed:true,activation:'disabled'};}if(c.state!=='claimed')throw Error('New claim is not durably recorded');try{const result=await provider.initiate({reference:c.reference,amountP:c.amount_p});if(result.status!=='checkout_ready'||result.reference!==c.reference||!id.test(result.checkoutId))throw Error('Unmatched checkout response');const trusted=(raw,path)=>{const u=new URL(raw);if(u.origin!=='https://pay.hubtel.com'||u.username||u.password||u.search||u.hash||u.pathname!==path)throw Error('Untrusted checkout URL');return u.toString();};const url=trusted(result.url,'/'+result.checkoutId),directUrl=result.directUrl==null?null:trusted(result.directUrl,'/'+result.checkoutId+'/direct');if(await store.checkout(claimId,result.checkoutId)!=='checkout_ready')throw Error('Checkout completion not confirmed');const recorded=await read(claimId);if(recorded.state!=='checkout_ready'||recorded.checkout_id!==result.checkoutId)throw Error('Checkout readback not confirmed');return {state:'checkout_ready',url,directUrl,activation:'disabled'};}catch(e){if(await store.review(claimId)!=='review_required')throw Error('Independent billing review not confirmed');return {state:'review_required',diagnostic:onlineDiagnostic(e),activation:'disabled'};}},
  async reconcile(claimId){const c=await read(claimId);if(c.state==='verified_payment')return {state:c.state,replayed:true,activation:'disabled'};const created=Date.parse(c.created_at);if(!Number.isFinite(created)||clock()-created<300000)return {state:'awaiting_confirmation',activation:'disabled'};let p;try{p=await provider.lookup({reference:c.reference,amountP:c.amount_p});}catch(e){return {state:'review_required',diagnostic:onlineDiagnostic(e),activation:'disabled'};}if(p.status!=='verified_payment')return {state:'unverified',activation:'disabled'};if(p.reference!==c.reference||p.amountP!==c.amount_p||p.currency!=='GHS'||!id.test(p.transactionId)||p.transactionId.startsWith('fixture-')||![p.grossP,p.feeP,p.netP].every(Number.isSafeInteger)||p.feeP<0||p.netP<0||p.grossP!==p.feeP+p.netP||!(p.grossP===c.amount_p||(p.netP===c.amount_p&&p.feeP>0))||! /^[A-Za-z0-9 _-]{1,40}$/.test(p.paymentMethod))throw Error('Unmatched payment evidence');if(await store.paid(claimId,p)!=='verified_payment')throw Error('Payment persistence not confirmed');if(!exactSettlement(await read(claimId),p))throw Error('Payment readback not confirmed');return {state:'verified_payment',activation:'disabled'};}
 };
}
