import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {rehearseUnboundHubtelSettlement} from './provider-evidence-rehearsal';
type Config=Parameters<typeof rehearseUnboundHubtelSettlement>[1];
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000};
export const MAX_HUBTEL_RECOVERY_BATCH=20;
// Only previously claimed collections are eligible; never dispatch or infer
// provider identity from a missing response. The explicit cursor permits a
// caller to finish a bounded pass even when early collections stay unresolved.
export async function rehearseHubtelRecoveryBatch(config:Config,transport:typeof fetch,limit=10,afterId?:string){
 if(!paymentRehearsalAllowed(process.env)||typeof transport!=='function'||config.mode!=='sandbox'||!Number.isSafeInteger(limit)||limit<1||limit>MAX_HUBTEL_RECOVERY_BATCH||afterId!==undefined&&(!afterId||afterId.length>200))throw Error('Bounded disposable Hubtel recovery required');
 const rows=await prisma.paymentIntent.findMany({where:{provider:'hubtel',mode:'sandbox',direction:'collection',purpose:'wallet_deposit',currency:'GHS',status:'processing',...(afterId?{id:{gt:afterId}}:{})},orderBy:{id:'asc'},take:limit+1,select:{id:true}});
 const result={scope:'synthetic_hubtel_recovery_pass_only' as const,authorization:'not_authorized' as const,scanned:0,attempted:0,settled:0,deferred:0,skipped:0,nextCursor:rows.length>limit?rows[limit-1].id:null as string|null};
 for(const row of rows.slice(0,limit)){
  result.scanned++;
  const claim=await prisma.$transaction(async tx=>{
   const i=await tx.paymentIntent.findUnique({where:{id:row.id}});
   if(!i||i.status!=='processing'||i.provider!=='hubtel'||i.mode!=='sandbox'||i.direction!=='collection'||i.purpose!=='wallet_deposit'||i.currency!=='GHS'||i.feeP!==0||i.amountP!==i.totalP||!i.walletId||i.userId!==i.requestedByUserId)return null;
   const claims=await tx.auditLog.findMany({where:{entityType:'payment_intent',entityId:i.id,action:'payment.synthetic.dispatch_claimed'},take:2});
   if(claims.length!==1||claims[0].actorId!==i.userId||claims[0].actorRole!=='customer')return null;
   const audit=await tx.auditLog.create({data:{actorId:i.userId,actorName:'Synthetic payment rehearsal',actorRole:'customer',action:'payment.synthetic.recovery_attempted',entityType:'payment_intent',entityId:i.id,detail:'Original-reference status lookup only; no dispatch'}});
   return {owner:i.userId,attemptId:audit.id};
  },options);
  if(!claim){result.skipped++;continue;}
  result.attempted++;
  let settled=false;
  try{const r=await rehearseUnboundHubtelSettlement(row.id,config,transport);settled=!!r.settlement.id;}catch{/* Ambiguous, unpaid, or mismatched status remains unresolved. */}
  await prisma.auditLog.create({data:{actorId:claim.owner,actorName:'Synthetic payment rehearsal',actorRole:'customer',action:settled?'payment.synthetic.recovery_settled':'payment.synthetic.recovery_deferred',entityType:'payment_intent',entityId:row.id,detail:JSON.stringify({attemptId:claim.attemptId,outcome:settled?'settlement_recorded':'status_or_settlement_unconfirmed',authorization:'not_authorized'})}});
  if(settled)result.settled++;else result.deferred++;
 }
 return result;
}
