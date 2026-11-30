import {loanSchedule} from './loan-schedule';
import type {LoanQuote} from './loan-quote';
type LoanEvidence={id:string;status:string;quoteJson:string|null;disbursedAt:Date|null;amountP:number;remainingBalanceP:number;totalPaidP:number;repayments:{amountP:number;principalP:number;interestP:number;createdAt:Date}[]};
/** Contractual arrears monitoring, not a general ledger, impairment calculation or regulatory return. */
export function portfolioMonitor(loans:LoanEvidence[],asOf:Date){
 if(loans.length>500)throw new RangeError('Portfolio exceeds supported report size');
 const ids=new Set<string>();const buckets=[{label:'Current',count:0,principalP:0,arrearsP:0},{label:'1–30 days',count:0,principalP:0,arrearsP:0},{label:'31–60 days',count:0,principalP:0,arrearsP:0},{label:'61–90 days',count:0,principalP:0,arrearsP:0},{label:'91+ days',count:0,principalP:0,arrearsP:0}];
 let eligibleCount=0,excludedCount=0,principalP=0,interestP=0,arrearsP=0;const exceptions:Record<string,number>={};
 const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
 for(const l of loans){if(ids.has(l.id)||!['active','defaulted'].includes(l.status))throw new Error('Unexpected portfolio record');ids.add(l.id);let reason='RECONCILIATION_REQUIRED';try{
  if(!l.quoteJson||!l.disbursedAt){reason='MISSING_CONTRACT_EVIDENCE';throw new Error(reason);}
  const q=JSON.parse(l.quoteJson) as LoanQuote,s=loanSchedule(q,l.disbursedAt,l.totalPaidP,asOf);
  if(l.repayments.some(r=>!Number.isFinite(r.createdAt.getTime())||r.createdAt<l.disbursedAt!||r.createdAt>asOf))throw new Error(reason);
  if(q.principalP!==l.amountP||s.remainingP!==l.remainingBalanceP||s.remainingP<=0||l.repayments.some(r=>![r.amountP,r.principalP,r.interestP].every(integer)||r.amountP<=0||r.principalP+r.interestP!==r.amountP)||l.repayments.reduce((n,r)=>n+r.amountP,0)!==s.paidP||l.repayments.reduce((n,r)=>n+r.principalP,0)!==q.principalP-s.principalOutstandingP||l.repayments.reduce((n,r)=>n+r.interestP,0)!==q.interestP-s.interestOutstandingP)throw new Error(reason);
  const days=s.daysPastDue,b=buckets[days===0?0:days<=30?1:days<=60?2:days<=90?3:4];b.count++;b.principalP+=s.principalOutstandingP;b.arrearsP+=s.arrearsP;eligibleCount++;principalP+=s.principalOutstandingP;interestP+=s.interestOutstandingP;arrearsP+=s.arrearsP;
 }catch{excludedCount++;exceptions[reason]=(exceptions[reason]??0)+1;}}
 const overduePrincipalP=buckets.slice(1).reduce((n,b)=>n+b.principalP,0);
 return {asOf:asOf.toISOString().slice(0,10),status:'contractual_monitoring_only',scope:'active_and_defaulted_records',currency:'GHS',recordCount:loans.length,eligibleCount,excludedCount,exceptions,buckets,principalP,interestP,arrearsP,overduePrincipalP,coverage:excludedCount?'partial':'all_selected_records',limitations:['Only active and defaulted records with reconcilable contractual quotes and repayment allocations are included. Excluded records may contain additional exposure.','Arrears include overdue contractual principal and interest; overdue principal exposure is the outstanding principal of loans with any overdue installment.','Not a reconciled general ledger, regulatory portfolio-at-risk return, impairment calculation or authorization to collect funds.']};
}
