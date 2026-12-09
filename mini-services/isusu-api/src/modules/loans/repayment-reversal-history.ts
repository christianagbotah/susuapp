import {createHash} from 'node:crypto';
import {allocatePayment,type LoanQuote} from './loan-quote';
import {reconcileRepaymentEvidence} from './repayment-evidence';
import type {Evidence} from '../journal/source-reconciliation';
type Receipt=Parameters<typeof reconcileRepaymentEvidence>[4][number]&{loanId:string;requestId:string;balanceAfterP:number};
export type Reversal={id:string;loanId:string;receiptId:string;reviewId:string;postedBy:string;postedAt:Date;journalEntryNo:string;transactionRef:string;balanceBeforeP:number;balanceAfterP:number;amountP:number;principalP:number;interestP:number;paidBeforeP:number;paidAfterP:number;remainingBeforeP:number;remainingAfterP:number};
export type Review={id:string;loanId:string;receiptId:string;status:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;amountP:number;principalP:number;interestP:number;paidP:number;remainingP:number;restoredPaidP:number;restoredRemainingP:number;sourceHash:string};
const valid=(v:number)=>Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
export function verifyReversalLink(loanId:string,owner:string,r:Receipt,c:Reversal,review:Review,j:Evidence['journals'][number]|undefined,t:Evidence['transactions'][number]|undefined){
 const W='2030 Member Wallet Liability',L='1040 Loan Portfolio',I='4020 Loan Interest & Fee Income';
 const lines=[[W,0,r.amountP],...(r.principalP?[[L,r.principalP,0]]:[]),...(r.interestP?[[I,r.interestP,0]]:[])].map(x=>JSON.stringify(x)).sort();
 if(!c.id||!c.postedBy||!owner||c.loanId!==loanId||r.loanId!==loanId||c.receiptId!==r.id||c.reviewId!==review.id||review.loanId!==loanId||review.receiptId!==r.id||review.status!=='reviewed'||review.reviewedBy!==c.postedBy||!review.preparedBy||review.preparedBy===c.postedBy||!review.reviewedAt||!Number.isFinite(+review.reviewedAt)||!Number.isFinite(+c.postedAt)||c.postedAt<review.reviewedAt||c.postedAt<=r.createdAt||!/^[a-f0-9]{64}$/.test(review.sourceHash)||
 ![c.amountP,c.principalP,c.interestP,c.paidBeforeP,c.paidAfterP,c.remainingBeforeP,c.remainingAfterP,c.balanceBeforeP,c.balanceAfterP].every(valid)||c.amountP!==r.amountP||c.principalP!==r.principalP||c.interestP!==r.interestP||c.amountP!==review.amountP||c.principalP!==review.principalP||c.interestP!==review.interestP||c.paidBeforeP!==review.paidP||c.paidAfterP!==review.restoredPaidP||c.remainingBeforeP!==review.remainingP||c.remainingAfterP!==review.restoredRemainingP||c.paidBeforeP-c.paidAfterP!==c.amountP||c.remainingAfterP-c.remainingBeforeP!==c.amountP||c.balanceAfterP-c.balanceBeforeP!==c.amountP||
 c.journalEntryNo!=='JV-R-'+r.journalEntryNo||c.transactionRef!=='REV-'+r.reference||!j||j.entryNo!==c.journalEntryNo||j.source!=='reversal:'+r.journalEntryNo||j.postedByUserId!==c.postedBy||JSON.stringify(j.lines.map(x=>JSON.stringify([x.account,x.debitP,x.creditP])).sort())!==JSON.stringify(lines)||!t||t.reference!==c.transactionRef||t.userId!==owner||t.type!=='loan_repayment_reversal'||t.currency!=='GHS'||t.status!=='completed'||t.amountP!==c.amountP||t.balanceAfterP!==c.balanceAfterP)throw Error('Exact reviewed reversal posting required');
 return createHash('sha256').update(JSON.stringify([c,review.sourceHash,j.entryNo,j.source,j.postedByUserId,lines,t.reference,t.userId,t.amountP,t.balanceAfterP])).digest('hex');
}
/** Reconstruct chronological push/pop events. Never delete or renumber original receipts.
 * Ties between reversal and payment events fail closed; ordinary same-millisecond
 * payments retain their original allocation-order tie breaker. */
export function replayRepaymentHistory<T extends Receipt>(q:LoanQuote,start:Date,paidP:number,remainingP:number,receipts:T[],reversals:Reversal[],now:Date){
 if(receipts.length>5000||reversals.length>5000||!Number.isFinite(+now)||!Number.isFinite(+start))throw Error('History limit');
 const ids=new Set<string>(),refs=new Set<string>(),journals=new Set<string>(),reversed=new Set<string>(),corrections=new Set<string>(),reviewIds=new Set<string>();
 const events=[...receipts.map(r=>({at:r.createdAt,r,c:null})),...reversals.map(c=>({at:c.postedAt,r:null,c}))].sort((a,b)=>+a.at-+b.at||(a.r&&b.r?b.r.remainingP-a.r.remainingP||a.r.id.localeCompare(b.r.id):0));
 let total=0;const stack:T[]=[];
 for(let i=0;i<events.length;i++){const e=events[i];if(!Number.isFinite(+e.at)||e.at<start||e.at>now||i>0&&+events[i-1].at===+e.at&&(!e.r||!events[i-1].r))throw Error('Ambiguous event chronology');
  if(e.r){const r=e.r;if(!r.id||!r.reference||!r.journalEntryNo||ids.has(r.id)||refs.has(r.reference)||journals.has(r.journalEntryNo))throw Error('Duplicate receipt');
   const a=allocatePayment(q,total,r.amountP);if(a.principalP!==r.principalP||a.interestP!==r.interestP||a.remainingP!==r.remainingP)throw Error('Receipt allocation mismatch');
   total+=r.amountP;stack.push(r);ids.add(r.id);refs.add(r.reference);journals.add(r.journalEntryNo);
  }else{const c=e.c!,r=stack[stack.length-1];if(!r||r.id!==c.receiptId||r.loanId!==c.loanId||reversed.has(r.id)||!c.id||corrections.has(c.id)||!c.reviewId||reviewIds.has(c.reviewId)||refs.has(c.transactionRef)||journals.has(c.journalEntryNo)||c.amountP!==r.amountP||c.principalP!==r.principalP||c.interestP!==r.interestP||c.paidBeforeP!==total||c.remainingBeforeP!==q.totalDueP-total||c.paidAfterP!==total-r.amountP||c.remainingAfterP!==q.totalDueP-c.paidAfterP||c.balanceAfterP-c.balanceBeforeP!==c.amountP)throw Error('Only current latest repayment may be reversed');
   total=c.paidAfterP;stack.pop();reversed.add(r.id);corrections.add(c.id);reviewIds.add(c.reviewId);refs.add(c.transactionRef);journals.add(c.journalEntryNo);
  }
 }
 if(total!==paidP||q.totalDueP-total!==remainingP)throw Error('History does not reconcile current loan');
 // Effective receipts must independently reconstruct the current contract.
 const schedule=reconcileRepaymentEvidence(q,start,paidP,remainingP,stack,now);
 return {receipts:stack,reversed,schedule};
}
