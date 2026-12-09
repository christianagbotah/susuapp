import {createHash} from 'node:crypto';
import {reconcileRepaymentEvidence} from './repayment-evidence';
import {loanSchedule} from './loan-schedule';
import {allocationAt,type LoanQuote} from './loan-quote';
import type {PostingLoan,PostingProof} from './portfolio-posting-evidence';
type Loan=PostingLoan&{status:string;totalPaidP:number;remainingBalanceP:number;repayments:Parameters<typeof reconcileRepaymentEvidence>[4]};
export function repaymentCorrectionSource(l:Loan,proof:PostingProof|undefined,now:Date){
 if(!l.id||!l.applicantId||!l.quoteJson||!l.disbursedAt||!['active','repaid'].includes(l.status)||proof?.status!=='matched'||!/^[a-f0-9]{64}$/.test(proof.hash)||!l.repayments.length)throw Error('Complete contractual and posting evidence required');
 const q=JSON.parse(l.quoteJson) as LoanQuote;
 if(q.principalP!==l.amountP||q.term!==l.term||q.unit!==l.termUnit||(l.status==='repaid')!==(l.remainingBalanceP===0))throw Error('Loan terms or status mismatch');
 const current=reconcileRepaymentEvidence(q,l.disbursedAt,l.totalPaidP,l.remainingBalanceP,l.repayments,now);
 const latest=[...l.repayments].sort((a,b)=>a.remainingP-b.remainingP)[0];
 if(latest.remainingP!==l.remainingBalanceP)throw Error('Latest receipt mismatch');
 const restoredPaidP=l.totalPaidP-latest.amountP,restoredRemainingP=l.remainingBalanceP+latest.amountP;
 const restored=loanSchedule(q,l.disbursedAt,restoredPaidP,now),before=allocationAt(q,restoredPaidP),after=allocationAt(q,l.totalPaidP);
 if(restored.remainingP!==restoredRemainingP||after.principalP-before.principalP!==latest.principalP||after.interestP-before.interestP!==latest.interestP||restored.principalOutstandingP-current.principalOutstandingP!==latest.principalP||restored.interestOutstandingP-current.interestOutstandingP!==latest.interestP||!restored.nextDueDate)throw Error('Restored allocation mismatch');
 const sourceHash=createHash('sha256').update(JSON.stringify(['repayment-correction-v1',l.id,l.applicantId,l.status,l.disbursedAt,l.quoteJson,l.totalPaidP,l.remainingBalanceP,proof.hash,latest.id,latest.reference,latest.journalEntryNo,latest.createdAt,latest.amountP,latest.principalP,latest.interestP,latest.remainingP])).digest('hex');
 return {receiptId:latest.id,reference:latest.reference,sourceHash,amountP:latest.amountP,principalP:latest.principalP,interestP:latest.interestP,paidP:l.totalPaidP,remainingP:l.remainingBalanceP,loanStatus:l.status,restoredPaidP,restoredRemainingP,restoredNextDueDate:restored.nextDueDate,restoredStatus:'active' as const};
}
