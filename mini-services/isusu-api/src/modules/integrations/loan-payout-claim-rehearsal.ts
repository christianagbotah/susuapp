import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000};
function guard(){if(!paymentRehearsalAllowed(process.env))throw Error('Disposable payment rehearsal required');}
type ClaimTerms={loanId:string;reviewId:string;actorId:string;clientReference:string;claimHash:string};
// Only a newly committed claim is eligible for future dispatch. A replay,
// interruption or conflicting claim never grants another send. No I/O here.
export async function claimSyntheticLoanPayout(t:ClaimTerms){
 guard();
 if(!t||![t.loanId,t.reviewId,t.actorId].every(x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,150}$/.test(x))||
 !/^[A-Za-z0-9]{1,36}$/.test(t.clientReference)||! /^[a-f0-9]{64}$/.test(t.claimHash))throw Error('Complete claim evidence required');
 return prisma.$transaction(async tx=>{
  const review=await tx.loanExternalPayoutReview.findUnique({where:{id:t.reviewId}});
  const actor=await tx.user.findUnique({where:{id:t.actorId},select:{role:true}});
  if(!review||review.loanId!==t.loanId||review.channel!=='momo'||review.status!=='reviewed'||review.reviewedBy!==t.actorId||review.preparedBy===t.actorId||actor?.role!=='accountant')throw Error('Independent reviewed payout required');
  const old=await tx.loanExternalPayoutClaim.findUnique({where:{loanId:t.loanId}});
  if(old){
   if(old.reviewId!==t.reviewId||old.claimedBy!==t.actorId||old.clientReference!==t.clientReference||old.claimHash!==t.claimHash)throw Error('Original payout claim differs');
   return {id:old.id,created:false,authorization:'not_authorized' as const};
  }
  const r=await tx.loanExternalPayoutClaim.create({data:{loanId:t.loanId,reviewId:t.reviewId,claimedBy:t.actorId,clientReference:t.clientReference,claimHash:t.claimHash}});
  await tx.auditLog.create({data:{actorId:t.actorId,actorName:'Synthetic payout rehearsal',actorRole:'accountant',action:'loan.synthetic.payout_claimed',entityType:'loan_external_payout_claim',entityId:r.id,detail:'Durable claim only; no send or financial authority'}});
  return {id:r.id,created:true,authorization:'not_authorized' as const};
 },options);
}
// The acknowledgement is not verified settlement. It can be bound once only.
export async function bindSyntheticLoanPayoutAcknowledgement(id:string,claimHash:string,providerReference:string){
 guard();
 if(!/^[a-f0-9]{64}$/.test(claimHash)||!/^[A-Za-z0-9_.-]{1,150}$/.test(providerReference))throw Error('Invalid acknowledgement');
 return prisma.$transaction(async tx=>{
  const old=await tx.loanExternalPayoutClaim.findUniqueOrThrow({where:{id}});
  if(old.claimHash!==claimHash||old.clientReference===providerReference)throw Error('Original claim mismatch');
  if(old.status==='accepted'){
   if(old.providerReference!==providerReference)throw Error('Original acknowledgement differs');
   return {replayed:true,authorization:'not_authorized' as const};
  }
  const result=await tx.loanExternalPayoutClaim.updateMany({where:{id,claimHash,status:'claimed',providerReference:null},data:{status:'accepted',providerReference,acceptedAt:new Date()}});
  if(result.count!==1)throw Error('Claim changed; recover original reference');
  return {replayed:false,authorization:'not_authorized' as const};
 },options);
}
