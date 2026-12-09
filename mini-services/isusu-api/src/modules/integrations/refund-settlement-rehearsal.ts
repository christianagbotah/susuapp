import {Prisma} from '@prisma/client';
import {prisma,toGhs} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {projectSyntheticRefundStatus,refundDebit,requireRefundProviderCapacity} from './refund-settlement-proof';
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000};
// Only accepts explicitly injected synthetic status fixture, never a real provider
// request or public HTTP callback. No commercial refund or initiation authority.
export async function rehearseRefundSettlement(reviewId:string,accountantId:string,lookup:(requestId:string)=>Promise<string>){
 if(!paymentRehearsalAllowed(process.env)||typeof lookup!=='function')throw Error('Disposable refund rehearsal required');
 const before=await prisma.paymentRefundReview.findUniqueOrThrow({where:{id:reviewId},include:{paymentIntent:true}});
 const i=before.paymentIntent,terms={reviewId:before.id,requestId:before.requestId,provider:i.provider,mode:i.mode,providerReference:i.providerReference,amountP:before.amountP,currency:i.currency,status:before.status,originalAmountP:i.amountP,settledAt:i.settledAt};
 if(before.status!=='reviewed'||before.reviewedBy!==accountantId||before.preparedBy===accountantId||i.mode!=='sandbox'||i.status!=='success'||!i.settledAt||!i.providerReference)throw Error('Independent reviewed settled sandbox collection required');
 const actor=await prisma.user.findUnique({where:{id:accountantId},select:{role:true}});if(actor?.role!=='accountant')throw Error('Accountant required');
 requireRefundProviderCapacity(i.provider,before.amountP,i.amountP,i.settledAt,new Date());
 const proof=projectSyntheticRefundStatus(terms,await lookup(before.requestId));
 return prisma.$transaction(async tx=>{
  const r=await tx.paymentRefundReview.findUniqueOrThrow({where:{id:reviewId},include:{paymentIntent:{include:{settlement:true}}}}),p=r.paymentIntent,s=p.settlement;
  const a=await tx.user.findUnique({where:{id:accountantId},select:{role:true,name:true}});
  if(a?.role!=='accountant'||r.status!=='reviewed'||r.reviewedBy!==accountantId||r.preparedBy===accountantId||!r.reviewedAt||r.requestId!==before.requestId||r.amountP!==proof.amountP||p.id!==i.id||p.provider!==i.provider||p.mode!=='sandbox'||p.providerReference!==i.providerReference||p.status!=='success'||p.direction!=='collection'||p.purpose!=='wallet_deposit'||p.currency!=='GHS'||p.feeP!==0||p.totalP!==p.amountP||!p.settledAt||!s||s.amountP!==p.amountP||s.totalP!==p.totalP||s.feeP!==0||s.userId!==p.userId||s.walletId!==p.walletId)throw Error('Refund source changed');
  requireRefundProviderCapacity(p.provider,r.amountP,p.amountP,p.settledAt,new Date());
  const originalTxn=await tx.txn.findUnique({where:{reference:s.txnReference}}),originalJournal=await tx.journalEntry.findUnique({where:{entryNo:s.journalEntryNo},include:{lines:{take:3}}});
  if(!originalTxn||originalTxn.userId!==p.userId||originalTxn.type!=='deposit'||originalTxn.status!=='completed'||originalTxn.currency!=='GHS'||originalTxn.amountP!==p.amountP||!originalJournal||originalJournal.source!=='wallet_deposit:'+p.reference||originalJournal.lines.length!==2||!originalJournal.lines.some(l=>l.account==='1020 Mobile money settlement float'&&l.debitP===p.amountP&&l.creditP===0)||!originalJournal.lines.some(l=>l.account==='2030 Member Wallet Liability'&&l.creditP===p.amountP&&l.debitP===0)||await tx.journalEntry.findFirst({where:{source:'reversal:'+s.journalEntryNo}}))throw Error('Original deposit posting not reconciled');
  const event=await tx.paymentProviderEvent.findFirst({where:{paymentIntentId:p.id,provider:p.provider,clientReference:p.clientReference,providerReference:p.providerReference,providerAmountP:p.totalP,providerCurrency:'GHS',statusCheckStatus:'verified',processedAt:{not:null},attempts:{gte:1},providerStatus:{in:['Paid','success']},signatureStatus:p.provider==='paystack'?'verified':'not_supported'}});
  if(!event)throw Error('Verified original collection required');
  const prior=await tx.paymentRefundSettlement.findUnique({where:{reviewId}});
  if(prior){if(prior.providerRefundReference!==proof.providerRefundReference||prior.amountP!==proof.amountP||prior.postedBy!==accountantId)throw Error('Conflicting refund evidence');const t=await tx.txn.findUnique({where:{reference:prior.transactionRef}}),j=await tx.journalEntry.findUnique({where:{entryNo:prior.journalEntryNo},include:{lines:{take:3}}});if(!t||t.userId!==p.userId||t.type!=='withdrawal'||t.currency!=='GHS'||t.status!=='completed'||t.amountP!==prior.amountP||t.balanceAfterP!==prior.balanceAfterP||!j||j.source!=='wallet_refund:'+r.id||j.postedByUserId!==accountantId||j.lines.length!==2||!j.lines.some(l=>l.account==='2030 Member Wallet Liability'&&l.debitP===r.amountP&&l.creditP===0)||!j.lines.some(l=>l.account==='1020 Mobile money settlement float'&&l.creditP===r.amountP&&l.debitP===0))throw Error('Refund posting evidence missing');return {record:prior,replayed:true,authorization:'not_authorized' as const};}
  const previous=await tx.paymentRefundSettlement.aggregate({where:{paymentIntentId:p.id},_sum:{amountP:true}});
  if((previous._sum.amountP??0)+r.amountP>p.amountP)throw Error('Refund exceeds original collected amount');
  const w=await tx.wallet.findUnique({where:{id:s.walletId}});if(!w||w.userId!==p.userId||w.type!=='main'||w.status!=='active'||w.currency!=='GHS')throw Error('Active original wallet required');
  const after=refundDebit(w.balanceP,r.amountP);
  const updated=await tx.wallet.updateMany({where:{id:w.id,userId:p.userId,type:'main',currency:'GHS',status:'active',balanceP:w.balanceP},data:{balanceP:after}});if(updated.count!==1)throw Error('Wallet changed');
  const journal=await new JournalService().post(a.name,'Synthetic partial payment refund','wallet_refund:'+r.id,[{account:'2030 Member Wallet Liability',debit:toGhs(r.amountP)},{account:'1020 Mobile money settlement float',credit:toGhs(r.amountP)}],accountantId,tx);
  const transactionRef='REFUND-'+r.id;
  await tx.txn.create({data:{userId:p.userId,type:'withdrawal',amountP:r.amountP,currency:'GHS',status:'completed',description:'Synthetic reviewed payment refund',reference:transactionRef,category:'Payment refund',balanceAfterP:after}});
  const record=await tx.paymentRefundSettlement.create({data:{reviewId,paymentIntentId:p.id,provider:p.provider,providerRefundReference:proof.providerRefundReference,payloadHash:proof.payloadHash,amountP:r.amountP,postedBy:accountantId,balanceBeforeP:w.balanceP,balanceAfterP:after,transactionRef,journalEntryNo:journal.entryNo}});
  await tx.auditLog.create({data:{actorId:accountantId,actorName:a.name,actorRole:'accountant',action:'payment.synthetic.refund_settled',entityType:'payment_refund_settlement',entityId:record.id,detail:JSON.stringify({reviewId,paymentIntentId:p.id,transactionRef,journalEntryNo:journal.entryNo,authorization:'not_authorized'})}});
  return {record,replayed:false,authorization:'not_authorized' as const};
 },opts);
}
