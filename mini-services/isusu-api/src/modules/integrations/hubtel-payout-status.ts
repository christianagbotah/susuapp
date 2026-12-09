import {createHash} from 'node:crypto';
// Read-only contract projection. No provider calls, credential handling,
// destination enrollment, payout dispatch, loan activation, or accounting authority.
// The caller must establish these terms through a separately approved destination
// and durable dispatch record before a real status response can be meaningful.
export type PayoutStatusTerms={
 mode:'sandbox';provider:'hubtel';purpose:'loan_disbursement';channel:'mtn-gh'|'vodafone-gh'|'tigo-gh';
 loanId:string;reviewId:string;quoteHash:string;approvalId:string;appraisalId:string;
 destinationEvidenceId:string;recipient:string;clientReference:string;providerReference:string|null;
 amountP:number;maxFeeP:number;currency:'GHS';
};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const id=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,150}$/.test(x);
const minor=(x:number)=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647;
function asMinor(x:unknown){
 if(typeof x!=='number'||!Number.isFinite(x))throw Error('Invalid payout amount');
 const v=String(x);if(!/^(0|[1-9][0-9]{0,8})(\.[0-9]{1,2})?$/.test(v))throw Error('Invalid payout precision');
 const [whole,frac='']=v.split('.'),p=Number(whole)*100+Number(frac.padEnd(2,'0'));if(!minor(p))throw Error('Payout amount out of bounds');return p;
}
export function projectHubtelPayoutStatus(t:PayoutStatusTerms,raw:string){
 if(!t||t.mode!=='sandbox'||t.provider!=='hubtel'||t.purpose!=='loan_disbursement'||t.currency!=='GHS'||!['mtn-gh','vodafone-gh','tigo-gh'].includes(t.channel)||![t.loanId,t.reviewId,t.approvalId,t.appraisalId,t.destinationEvidenceId].every(id)||!/^[a-f0-9]{64}$/.test(t.quoteHash)||!/^233[0-9]{9}$/.test(t.recipient)||!/^[A-Za-z0-9]{1,36}$/.test(t.clientReference)||t.providerReference!==null&&(!id(t.providerReference)||t.providerReference===t.clientReference)||!minor(t.amountP)||!t.amountP||!minor(t.maxFeeP)||t.amountP+t.maxFeeP>2147483647||typeof raw!=='string'||Buffer.byteLength(raw)>32768)throw Error('Complete sandbox payout terms required');
 const x:unknown=JSON.parse(raw);
 // The documented status schema is deliberately distinct from collection Paid responses.
 if(!object(x)||x.ResponseCode!=='success'||'responseCode' in x||'data' in x||!object(x.Data))throw Error('Payout status not confirmed');
 const d=x.Data;
 const aliases=['transactionId','clientReference','amount','fees','channel','customerNumber','TransactionStatus','NetworkTransactionId','currency','currencyCode','CurrencyCode'];
 if(aliases.some(k=>k in d))throw Error('Ambiguous payout status fields');
 if(d.transactionStatus!=='success'||!id(d.TransactionId)||d.TransactionId===t.clientReference||t.providerReference!==null&&d.TransactionId!==t.providerReference||!id(d.networkTransactionId)||d.ClientReference!==t.clientReference||d.Channel!==t.channel||d.CustomerNumber!==t.recipient||asMinor(d.Amount)!==t.amountP)throw Error('Payout status does not bind original reviewed terms');
 const feeP=asMinor(d.Fees);if(feeP>t.maxFeeP)throw Error('Payout fee exceeds reviewed limit');
 // Hubtel's published example has no currency field. Absence is not currency
 // confirmation. Even an explicit currency match is not destination ownership,
 // independently authenticated transport, or bank settlement evidence.
 if(d.Currency!==undefined&&d.Currency!=='GHS')throw Error('Payout currency mismatch');
 const sourceHash=createHash('sha256').update(JSON.stringify(['hubtel-payout-terms-v1',t.loanId,t.reviewId,t.quoteHash,t.approvalId,t.appraisalId,t.destinationEvidenceId,t.channel,t.recipient,t.clientReference,t.providerReference,t.amountP,t.maxFeeP,t.currency])).digest('hex');
 return Object.freeze({scope:'payout_status_shape_only' as const,authorization:'not_authorized' as const,sourceHash,provider:'hubtel' as const,mode:'sandbox' as const,clientReference:t.clientReference,providerReference:d.TransactionId,networkReference:d.networkTransactionId,amountP:t.amountP,feeP,currencyEvidence:d.Currency==='GHS'?'explicit_match' as const:'missing' as const,payloadHash:createHash('sha256').update(raw).digest('hex')});
}
