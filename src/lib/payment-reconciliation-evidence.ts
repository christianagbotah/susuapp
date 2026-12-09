const statuses=['pending','processing','success','failed','cancelled','expired','review'] as const;
const fields=['total','recordedLinkMatches','unresolved','exceptions','terminalWithoutSettlement'] as const;
type Status=typeof statuses[number];
export type PaymentEvidenceBucket={mode:'sandbox'|'live';total:number;statusCounts:Record<Status,number>;recordedLinkMatches:number;unresolved:number;exceptions:number;terminalWithoutSettlement:number};
export type CallbackRecovery={recorded:number;awaitingStatus:number;verifiedAwaitingSettlement:number;settled:number;exceptions:number};
export type RefundEvidenceBucket={mode:'sandbox'|'live';total:number;pending:number;reviewedUnposted:number;rejected:number;postedMatches:number;exceptions:number;postedAmountP:number};
export type PaymentEvidenceSnapshot={asOf:string;total:number;coverage:'empty'|'recorded_rows_only';buckets:PaymentEvidenceBucket[];callbackRecovery:CallbackRecovery;refundEvidence:RefundEvidenceBucket[]};
const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=500;
function object(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v);}
export function parsePaymentEvidence(v:unknown):PaymentEvidenceSnapshot{
 if(!object(v)||v.scope!=='recorded_payment_reconciliation_evidence_only'||v.authorization!=='not_authorized'||!count(v.total)||typeof v.asOf!=='string'||!Number.isFinite(Date.parse(v.asOf))||!Array.isArray(v.buckets)||v.buckets.length!==2||v.coverage!==(v.total===0?'empty':'recorded_rows_only'))throw Error('Invalid reconciliation snapshot');
 const buckets:PaymentEvidenceBucket[]=v.buckets.map((b:unknown)=>{
  if(!object(b)||(b.mode!=='sandbox'&&b.mode!=='live')||!fields.every(k=>count(b[k]))||!object(b.statusCounts))throw Error('Invalid reconciliation bucket');
  const sc=b.statusCounts;if(Object.keys(sc).length!==statuses.length||!statuses.every(k=>count(sc[k])))throw Error('Invalid status counts');
  const result={mode:b.mode,total:b.total as number,statusCounts:Object.fromEntries(statuses.map(k=>[k,sc[k]])) as Record<Status,number>,recordedLinkMatches:b.recordedLinkMatches as number,unresolved:b.unresolved as number,exceptions:b.exceptions as number,terminalWithoutSettlement:b.terminalWithoutSettlement as number} satisfies PaymentEvidenceBucket;
  const c=result.statusCounts;
  if(Object.values(c).reduce((a,n)=>a+n,0)!==result.total||result.recordedLinkMatches+result.unresolved+result.exceptions+result.terminalWithoutSettlement!==result.total||result.recordedLinkMatches>c.success||result.unresolved>c.pending+c.processing+c.review||result.terminalWithoutSettlement>c.failed+c.cancelled+c.expired)throw Error('Reconciliation counts do not balance');
  return result;
 });
 if(new Set(buckets.map(b=>b.mode)).size!==2||buckets.reduce((a,b)=>a+b.total,0)!==v.total)throw Error('Reconciliation modes or totals do not match');
 const c=v.callbackRecovery;
 if(!object(c)||!['recorded','awaitingStatus','verifiedAwaitingSettlement','settled','exceptions'].every(k=>count(c[k])))throw Error('Invalid callback recovery counts');
 const callbackRecovery={recorded:c.recorded as number,awaitingStatus:c.awaitingStatus as number,verifiedAwaitingSettlement:c.verifiedAwaitingSettlement as number,settled:c.settled as number,exceptions:c.exceptions as number};
 if(callbackRecovery.recorded!==callbackRecovery.awaitingStatus+callbackRecovery.verifiedAwaitingSettlement+callbackRecovery.settled+callbackRecovery.exceptions||callbackRecovery.recorded>v.total||callbackRecovery.settled>buckets.find(b=>b.mode==='sandbox')!.recordedLinkMatches)throw Error('Callback recovery counts do not reconcile');
 if(!Array.isArray(v.refundEvidence)||v.refundEvidence.length!==2)throw Error('Invalid refund evidence');
 const refundEvidence:RefundEvidenceBucket[]=v.refundEvidence.map((b:unknown)=>{
  if(!object(b)||(b.mode!=='sandbox'&&b.mode!=='live')||!['total','pending','reviewedUnposted','rejected','postedMatches','exceptions'].every(k=>count(b[k]))||typeof b.postedAmountP!=='number'||!Number.isSafeInteger(b.postedAmountP)||b.postedAmountP<0)throw Error('Invalid refund evidence counts');
  const x={mode:b.mode,total:b.total as number,pending:b.pending as number,reviewedUnposted:b.reviewedUnposted as number,rejected:b.rejected as number,postedMatches:b.postedMatches as number,exceptions:b.exceptions as number,postedAmountP:b.postedAmountP} satisfies RefundEvidenceBucket;
  if(x.total!==x.pending+x.reviewedUnposted+x.rejected+x.postedMatches+x.exceptions||x.postedAmountP<x.postedMatches||x.postedAmountP>x.postedMatches*2147483647||x.mode==='live'&&x.postedMatches!==0)throw Error('Refund evidence does not reconcile');
  return x;
 });
 if(new Set(refundEvidence.map(b=>b.mode)).size!==2||refundEvidence.reduce((a,b)=>a+b.total,0)>500||v.total===0&&refundEvidence.some(b=>b.total>0))throw Error('Refund evidence bound exceeded');
 return {asOf:v.asOf,total:v.total,coverage:v.total===0?'empty':'recorded_rows_only',buckets,callbackRecovery,refundEvidence};
}
