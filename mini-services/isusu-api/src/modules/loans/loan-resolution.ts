import {createHash} from 'node:crypto';
import {allocationAt,type LoanQuote} from './loan-quote';
import {reconcileRepaymentEvidence} from './repayment-evidence';
import type {PostingLoan,PostingProof} from './portfolio-posting-evidence';
export type ResolutionKind='negotiated_settlement'|'write_off';
type SourceLoan=PostingLoan&{status:string;totalPaidP:number;remainingBalanceP:number;repayments:Parameters<typeof reconcileRepaymentEvidence>[4]};
export function resolutionSource(loan:SourceLoan,proof:PostingProof|undefined,now:Date){
 if(!loan.id||!loan.applicantId||!['active','defaulted'].includes(loan.status)||!loan.quoteJson||!loan.disbursedAt||proof?.status!=='matched'||!(/^[a-f0-9]{64}$/).test(proof.hash))throw Error('Complete recorded loan source required');
 const quote=JSON.parse(loan.quoteJson) as LoanQuote;
 if(quote.principalP!==loan.amountP||quote.term!==loan.term||quote.unit!==loan.termUnit)throw Error('Contract differs from loan');
 const schedule=reconcileRepaymentEvidence(quote,loan.disbursedAt,loan.totalPaidP,loan.remainingBalanceP,loan.repayments,now);
 if(schedule.remainingP<=0||schedule.principalOutstandingP+schedule.interestOutstandingP!==schedule.remainingP)throw Error('Outstanding contract required');
 const quoteHash=createHash('sha256').update(loan.quoteJson).digest('hex');
 const sourceHash=createHash('sha256').update(JSON.stringify(['loan-resolution-v1',loan.id,loan.applicantId,loan.status,loan.disbursedAt,quoteHash,loan.totalPaidP,loan.remainingBalanceP,proof.hash])).digest('hex');
 return {quote,quoteHash,sourceHash,postingHash:proof.hash,loanStatus:loan.status,totalPaidP:loan.totalPaidP,principalP:schedule.principalOutstandingP,interestP:schedule.interestOutstandingP,daysPastDue:schedule.daysPastDue,writeOffEligible:loan.status==='defaulted'&&schedule.daysPastDue>0&&schedule.principalOutstandingP>0};
}
export function resolutionTerms(source:ReturnType<typeof resolutionSource>,kind:ResolutionKind,recoveryP:number){
 const total=source.principalP+source.interestP;
 if(!Number.isSafeInteger(recoveryP)||recoveryP<0||recoveryP>=total||!['negotiated_settlement','write_off'].includes(kind))throw Error('Invalid proposed recovery');
 if(kind==='write_off'?recoveryP!==0||!source.writeOffEligible:recoveryP===0)throw Error('Ineligible resolution proposal');
 const before=allocationAt(source.quote,source.totalPaidP),after=allocationAt(source.quote,source.totalPaidP+recoveryP);
 const principalRecoveryP=after.principalP-before.principalP,interestRecoveryP=after.interestP-before.interestP;
 const principalConcessionP=source.principalP-principalRecoveryP,interestConcessionP=source.interestP-interestRecoveryP;
 if(principalRecoveryP+interestRecoveryP!==recoveryP||principalConcessionP<0||interestConcessionP<0||principalConcessionP+interestConcessionP!==total-recoveryP)throw Error('Proposed recovery does not reconcile');
 return {kind,recoveryP,principalP:source.principalP,interestP:source.interestP,principalRecoveryP,interestRecoveryP,principalConcessionP,interestConcessionP,sourceHash:source.sourceHash,quoteHash:source.quoteHash,postingHash:source.postingHash,loanStatus:source.loanStatus,totalPaidP:source.totalPaidP};
}
