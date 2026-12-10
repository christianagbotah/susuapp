import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {summarizeExternalPayoutEvidence,type ExternalPayoutEvidence} from './external-payout-reconciliation';
// No route or production data access. Read one consistent snapshot of fixture evidence.
export async function reconcileSyntheticExternalPayouts(){
 if(!paymentRehearsalAllowed(process.env))throw Error('Disposable payout rehearsal required');
 return prisma.$transaction(async tx=>{
  const asOf=new Date(),claims=await tx.loanExternalPayoutClaim.findMany({orderBy:{id:'asc'},take:501,include:{review:true,loan:true,syntheticSettlement:{include:{journal:{include:{lines:true}}}},statusObservations:{take:101,orderBy:{id:'asc'}}}});
  if(claims.length>500||claims.some(c=>c.statusObservations.length>100))throw Error('Payout evidence limit exceeded');
  const rows:ExternalPayoutEvidence[]=[];
  for(const c of claims){
   const app=await tx.loanApplication.findUnique({where:{loanId:c.loanId},include:{approval:true}});
   const audit=await tx.auditLog.findMany({where:{action:'loan.synthetic.external_settlement',entityType:'loan',entityId:c.loanId},take:2});
   rows.push({claim:c,review:c.review,loan:c.loan,observations:c.statusObservations,receipt:c.syntheticSettlement,journal:c.syntheticSettlement?.journal??null,audit,applicationStage:app?.stage??null,approvalStatus:app?.approval?.status??null});
  }
  return summarizeExternalPayoutEvidence(rows,asOf);
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,maxWait:3000,timeout:15000});
}
