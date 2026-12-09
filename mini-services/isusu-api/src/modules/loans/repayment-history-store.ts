import {createHash} from 'node:crypto';
import type {LoanRepayment,LoanRepaymentReversal} from '@prisma/client';
import type {Tx} from '../../data/persistence';
import {verifyRepaymentPostings} from './repayment-posting-evidence';
import {replayRepaymentHistory,verifyReversalLink} from './repayment-reversal-history';
import type {LoanQuote} from './loan-quote';
import type {Evidence} from '../journal/source-reconciliation';
export type HistoryLoan={id:string;applicantId:string;quoteJson:string|null;disbursedAt:Date|null;totalPaidP:number;remainingBalanceP:number;repayments:LoanRepayment[]};
const chunks=<T>(rows:T[])=>Array.from({length:Math.ceil(rows.length/200)},(_,i)=>rows.slice(i*200,i*200+200));
export async function readVerifiedRepaymentHistory(tx:Tx,l:HistoryLoan,now:Date,known?:LoanRepaymentReversal[]){
 if(!l.quoteJson||!l.disbursedAt||l.repayments.length>5000)throw Error('Complete contract required');
 const links=known??await tx.loanRepaymentReversal.findMany({where:{loanId:l.id},take:5001});
 if(links.length>5000||links.some(c=>c.loanId!==l.id))throw Error('Invalid correction history');
 const originals=new Map(l.repayments.map(r=>[r.id,r])),byReceipt=new Map(links.map(c=>[c.receiptId,c]));
 if(originals.size!==l.repayments.length||byReceipt.size!==links.length)throw Error('Duplicate repayment history');
 const journals:Evidence['journals']=[],transactions:Evidence['transactions']=[],mirrors:Evidence['journals']=[];
 const hashes:string[]=[];
 for(const batch of chunks(l.repayments)){
  const jr=batch.map(r=>r.journalEntryNo),refs=batch.map(r=>r.reference);
  const js=await tx.journalEntry.findMany({where:{entryNo:{in:jr}},select:{entryNo:true,source:true,postedByUserId:true,lines:{take:4,select:{account:true,debitP:true,creditP:true}}}});
  const ts=await tx.txn.findMany({where:{reference:{in:refs}},select:{reference:true,userId:true,type:true,amountP:true,currency:true,status:true,balanceAfterP:true}});
  verifyRepaymentPostings(l.id,l.applicantId,batch,js,ts,0);journals.push(...js);transactions.push(...ts);
  const rr=await tx.journalEntry.findMany({where:{source:{in:jr.map(r=>'reversal:'+r)}},take:batch.length+1,select:{entryNo:true,source:true,postedByUserId:true,lines:{take:4,select:{account:true,debitP:true,creditP:true}}}});
  if(rr.length!==batch.filter(r=>byReceipt.has(r.id)).length)throw Error('Unlinked reversal journal');mirrors.push(...rr);
  const credits=await tx.txn.count({where:{reference:{in:refs.map(ref=>'REV-'+ref)}}});if(credits!==rr.length)throw Error('Unlinked reversal transaction');
 }
 for(const batch of chunks(links)){
  const reviews=await tx.loanRepaymentCorrectionReview.findMany({where:{id:{in:batch.map(c=>c.reviewId)}}});
  const ts=await tx.txn.findMany({where:{reference:{in:batch.map(c=>c.transactionRef)}},select:{reference:true,userId:true,type:true,amountP:true,currency:true,status:true,balanceAfterP:true}});
  const audits=await tx.auditLog.findMany({where:{entityType:'loan_repayment_reversal',action:'loan.repayment_correction.post',entityId:{in:batch.map(c=>c.id)}},take:batch.length+1});
  if(reviews.length!==batch.length||ts.length!==batch.length||audits.length!==batch.length)throw Error('Incomplete reversal evidence');
  for(const c of batch){
   const r=originals.get(c.receiptId),v=reviews.find(x=>x.id===c.reviewId),j=mirrors.find(x=>x.entryNo===c.journalEntryNo),t=ts.find(x=>x.reference===c.transactionRef),aa=audits.filter(x=>x.entityId===c.id);
   if(!r||!v||aa.length!==1||aa[0].actorRole!=='accountant'||aa[0].actorId!==c.postedBy)throw Error('Independent posting audit required');
   const d=JSON.parse(aa[0].detail??'null');if(d?.reviewId!==c.reviewId||d.receiptId!==c.receiptId||d.journalEntryNo!==c.journalEntryNo||d.transactionRef!==c.transactionRef)throw Error('Posting audit mismatch');
   hashes.push(verifyReversalLink(l.id,l.applicantId,r,c,v,j,t));
  }
 }
 const replay=replayRepaymentHistory(JSON.parse(l.quoteJson) as LoanQuote,l.disbursedAt,l.totalPaidP,l.remainingBalanceP,l.repayments,links,now);
 return {...replay,links,verifiedOriginalJournals:new Set(l.repayments.filter(r=>replay.reversed.has(r.id)).map(r=>r.journalEntryNo)),correctionHash:createHash('sha256').update(JSON.stringify(hashes.sort())).digest('hex')};
}
