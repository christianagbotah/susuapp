import {reconcileRepaymentEvidence} from './repayment-evidence';
import {createHash} from 'node:crypto';
import type {LoanQuote} from './loan-quote';
import type {PostingProof} from './portfolio-posting-evidence';
type LoanEvidence={id:string;status:string;quoteJson:string|null;disbursedAt:Date|null;amountP:number;remainingBalanceP:number;totalPaidP:number;repayments:{id:string;reference:string;journalEntryNo:string;amountP:number;principalP:number;interestP:number;remainingP:number;createdAt:Date}[]};
/** Contractual arrears monitoring, not a general ledger, impairment calculation or regulatory return. */
export function portfolioMonitor(loans:LoanEvidence[],asOf:Date,proofs?:ReadonlyMap<string,PostingProof>){
 if(loans.length>500)throw new RangeError('Portfolio exceeds supported report size');
 const ids=new Set<string>();const buckets=[{label:'Current',count:0,principalP:0,arrearsP:0},{label:'1–30 days',count:0,principalP:0,arrearsP:0},{label:'31–60 days',count:0,principalP:0,arrearsP:0},{label:'61–90 days',count:0,principalP:0,arrearsP:0},{label:'91+ days',count:0,principalP:0,arrearsP:0}];
 let eligibleCount=0,excludedCount=0,principalP=0,interestP=0,arrearsP=0;const exceptions:Record<string,number>={};
 const refs=new Map<string,number>(),journals=new Map<string,number>();let receiptCount=0;
 for(const l of loans){receiptCount+=l.repayments.length;if(receiptCount>5000)throw new RangeError('Portfolio receipt evidence exceeds supported size');for(const r of l.repayments){refs.set(r.reference,(refs.get(r.reference)??0)+1);journals.set(r.journalEntryNo,(journals.get(r.journalEntryNo)??0)+1);}}
 for(const l of loans){if(ids.has(l.id)||!['active','defaulted'].includes(l.status))throw new Error('Unexpected portfolio record');ids.add(l.id);let reason='RECONCILIATION_REQUIRED';try{
  if(!l.quoteJson||!l.disbursedAt){reason='MISSING_CONTRACT_EVIDENCE';throw new Error(reason);}
  if(l.repayments.some(r=>refs.get(r.reference)!==1||journals.get(r.journalEntryNo)!==1)){reason='DUPLICATE_RECEIPT_EVIDENCE';throw new Error(reason);}
  if(proofs){const proof=proofs.get(l.id);if(!proof||proof.status!=='matched'){reason=proof?.status??'POSTING_EVIDENCE_UNAVAILABLE';throw Error(reason);}}
  const q=JSON.parse(l.quoteJson) as LoanQuote,s=reconcileRepaymentEvidence(q,l.disbursedAt,l.totalPaidP,l.remainingBalanceP,l.repayments,asOf);
  if(q.principalP!==l.amountP||s.remainingP<=0)throw new Error(reason);
  const days=s.daysPastDue,b=buckets[days===0?0:days<=30?1:days<=60?2:days<=90?3:4];b.count++;b.principalP+=s.principalOutstandingP;b.arrearsP+=s.arrearsP;eligibleCount++;principalP+=s.principalOutstandingP;interestP+=s.interestOutstandingP;arrearsP+=s.arrearsP;
 }catch{excludedCount++;exceptions[reason]=(exceptions[reason]??0)+1;}}
 const overduePrincipalP=buckets.slice(1).reduce((n,b)=>n+b.principalP,0);
 const evidenceFingerprint=createHash('sha256').update(JSON.stringify([proofs?'posting_checked_v1':'contractual_only_v1',[...loans].sort((a,b)=>a.id.localeCompare(b.id)).map(l=>[l.id,l.status,l.quoteJson,l.disbursedAt,l.amountP,l.remainingBalanceP,l.totalPaidP,[...l.repayments].sort((a,b)=>a.id.localeCompare(b.id)).map(r=>[r.id,r.reference,r.journalEntryNo,r.amountP,r.principalP,r.interestP,r.remainingP,r.createdAt]),proofs?.get(l.id)??null])])).digest('hex');
 return {evidenceFingerprint,evidenceBasis:proofs?'recorded_source_postings_checked':'contractual_only',asOf:asOf.toISOString().slice(0,10),status:'contractual_monitoring_only',scope:'active_and_defaulted_records',currency:'GHS',recordCount:loans.length,eligibleCount,excludedCount,exceptions,buckets,principalP,interestP,arrearsP,overduePrincipalP,coverage:excludedCount?'partial':'all_selected_records',limitations:['Only active and defaulted records with reconcilable contractual quotes and individually reconstructed chronological repayment receipts are included. Excluded records may contain additional exposure.','Arrears include overdue contractual principal and interest; overdue principal exposure is the outstanding principal of loans with any overdue installment.',proofs?'Included contracts also require matching recorded disbursement audit, transaction and journal evidence and exact unreversed repayment postings. This is not an institution-wide reconciled ledger, approved regulatory return, impairment calculation or authorization to collect funds.':'Receipt references are checked for uniqueness, not authenticated against ledger postings. Not a reconciled general ledger or approved regulatory return.']};
}
