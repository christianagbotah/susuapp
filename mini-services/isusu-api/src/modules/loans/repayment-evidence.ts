import {allocatePayment,type LoanQuote} from './loan-quote';
import {loanSchedule} from './loan-schedule';
type Receipt={id:string;reference:string;journalEntryNo:string;amountP:number;principalP:number;interestP:number;remainingP:number;createdAt:Date};
/** Rebuild every receipt allocation, not just aggregate balances. No rebate or additional fee assumed. */
export function reconcileRepaymentEvidence(q:LoanQuote,disbursedAt:Date,totalPaidP:number,remainingBalanceP:number,receipts:Receipt[],now:Date){
 const schedule=loanSchedule(q,disbursedAt,totalPaidP,now);if(receipts.length>5000||remainingBalanceP!==schedule.remainingP)throw Error('Incomplete repayment evidence');
 const refs=new Set<string>(),journals=new Set<string>(),ids=new Set<string>();let paidP=0;
 for(const r of [...receipts].sort((a,b)=>+a.createdAt-+b.createdAt||b.remainingP-a.remainingP||a.id.localeCompare(b.id))){
 if(!r.id||!r.reference||!r.journalEntryNo||ids.has(r.id)||refs.has(r.reference)||journals.has(r.journalEntryNo)||!Number.isFinite(+r.createdAt)||r.createdAt<disbursedAt||r.createdAt>now)throw Error('Invalid receipt evidence');
 const a=allocatePayment(q,paidP,r.amountP);if(a.principalP!==r.principalP||a.interestP!==r.interestP||a.remainingP!==r.remainingP)throw Error('Receipt allocation does not reconcile');
 paidP+=r.amountP;ids.add(r.id);refs.add(r.reference);journals.add(r.journalEntryNo);
 }
 if(paidP!==totalPaidP)throw Error('Missing repayment receipts');
 return {...schedule,contractualPayoff:{status:'contractual_balance_only' as const,amountP:schedule.remainingP,principalP:schedule.principalOutstandingP,interestP:schedule.interestOutstandingP,rebateP:0,additionalFeeP:0,authorization:'not_authorized' as const}};
}
