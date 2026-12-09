import {createHash} from 'node:crypto';
// Hubtel documents full mobile-money refunds within 45 days; partial refunds are Paystack-only.
export function requireRefundProviderCapacity(provider:string,amountP:number,originalAmountP:number,settledAt:Date|null,now:Date){
 if(!['hubtel','paystack'].includes(provider)||![amountP,originalAmountP].every(x=>Number.isSafeInteger(x)&&x>0&&x<=2147483647)||amountP>originalAmountP||!settledAt||!Number.isFinite(+settledAt)||!Number.isFinite(+now)||settledAt>now||provider==='hubtel'&&(amountP!==originalAmountP||+now-+settledAt>45*86400000))throw Error('Refund amount or age outside documented provider capacity');
}
export type RefundTerms={reviewId:string;requestId:string;provider:string;mode:string;providerReference:string|null;amountP:number;currency:string;status:string;originalAmountP:number;settledAt:Date|null};
export function projectSyntheticRefundStatus(terms:RefundTerms,raw:string,now=new Date()){
 requireRefundProviderCapacity(terms.provider,terms.amountP,terms.originalAmountP,terms.settledAt,now);
 if(terms.mode!=='sandbox'||!['hubtel','paystack'].includes(terms.provider)||terms.status!=='reviewed'||!terms.reviewId||!terms.requestId||!terms.providerReference||terms.currency!=='GHS'||!Number.isSafeInteger(terms.amountP)||terms.amountP<1||terms.amountP>2147483647||typeof raw!=='string'||Buffer.byteLength(raw)>16384)throw Error('Reviewed synthetic refund required');
 const x=JSON.parse(raw);
 // Internal fixture contract, deliberately not a claim about either provider API.
 if(!x||x.fixture!=='isusu-refund-v1'||x.mode!=='sandbox'||x.provider!==terms.provider||x.requestId!==terms.requestId||x.originalProviderReference!==terms.providerReference||typeof x.refundReference!=='string'||!(/^[A-Za-z0-9_-]{8,150}$/).test(x.refundReference)||x.refundReference===terms.providerReference||x.status!=='refunded'||x.amountP!==terms.amountP||x.currency!==terms.currency)throw Error('Exact terminal refund fixture proof required');
 return {providerRefundReference:x.refundReference as string,payloadHash:createHash('sha256').update(raw).digest('hex'),amountP:terms.amountP,currency:'GHS' as const};
}
export function refundDebit(balanceP:number,amountP:number){
 if(![balanceP,amountP].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647)||amountP===0||balanceP<amountP)throw Error('Insufficient current owned wallet balance');
 return balanceP-amountP;
}
