export type RefundRow={id:string;requestId:string;amountP:number;reasonCode:string;status:'pending'|'reviewed'|'rejected';createdAt:string;reviewedAt:string|null;decisionCode:string|null;paymentIntent:{reference:string;mode:'sandbox'|'live';provider:'hubtel'|'paystack'}};
export type RefundSnapshot={scope:'recorded_refund_review_only';authorization:'not_authorized';rows:RefundRow[]};
export const refundReasons=[['duplicate_collection','Duplicate collection'],['incorrect_amount','Incorrect amount'],['customer_request','Customer request'],['service_issue','Service issue']] as const;
export function refundAmountP(value:string){if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))throw Error('Enter a positive amount with up to two decimals');const [whole,fraction='']=value.split('.');const p=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(!Number.isSafeInteger(p)||p<1||p>2147483647)throw Error('Amount outside permitted range');return p;}
export function validateRefundSnapshot(r:RefundSnapshot){
 if(!r||r.scope!=='recorded_refund_review_only'||r.authorization!=='not_authorized'||!Array.isArray(r.rows)||r.rows.length>500)throw Error('Invalid refund records');
 const ids=new Set<string>(),keys=new Set<string>();
 for(const x of r.rows){
  if(!x||typeof x.id!=='string'||!x.id||ids.has(x.id)||typeof x.requestId!=='string'||!x.requestId||keys.has(x.requestId)||!Number.isSafeInteger(x.amountP)||x.amountP<1||x.amountP>2147483647||!refundReasons.some(([k])=>k===x.reasonCode)||!['pending','reviewed','rejected'].includes(x.status)||!Number.isFinite(Date.parse(x.createdAt))||!x.paymentIntent||!(/^[A-Z0-9-]{8,48}$/).test(x.paymentIntent.reference)||!['sandbox','live'].includes(x.paymentIntent.mode)||!['hubtel','paystack'].includes(x.paymentIntent.provider))throw Error('Invalid refund record');
  if(x.status==='pending'?(x.reviewedAt!==null||x.decisionCode!==null):(!x.reviewedAt||!Number.isFinite(Date.parse(x.reviewedAt))||Date.parse(x.reviewedAt)<Date.parse(x.createdAt)||x.decisionCode!==(x.status==='reviewed'?'evidence_reviewed':'evidence_insufficient')))throw Error('Inconsistent review status');
  ids.add(x.id);keys.add(x.requestId);
 }
 return r;
}

export type RefundAction={kind:'prepare';reference:string;amountP:number;reasonCode:string;requestId:string}|{kind:'decision';id:string;decision:'reviewed'|'rejected'};
export function confirmRefundAction(snapshot:RefundSnapshot,action:RefundAction,result:{id:string;status:string;authorization:string}){
 if(!result||result.authorization!=='not_authorized'||typeof result.id!=='string'||!result.id||!['pending','reviewed','rejected'].includes(result.status))throw Error('Unconfirmed review response');
 const row=snapshot.rows.find(r=>r.id===result.id);
 if(!row||row.status!==result.status)throw Error('Review not confirmed by recorded history');
 if(action.kind==='prepare'){
  if(row.requestId!==action.requestId||row.paymentIntent.reference!==action.reference||row.amountP!==action.amountP||row.reasonCode!==action.reasonCode)throw Error('Recorded proposal does not match request');
 }else if(row.id!==action.id||row.status!==action.decision)throw Error('Recorded decision does not match request');
 return row;
}
