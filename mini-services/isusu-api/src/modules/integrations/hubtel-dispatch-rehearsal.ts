import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {initiateHubtelSandboxCollection} from './hubtel-sandbox-collection-client';
type Config=Parameters<typeof initiateHubtelSandboxCollection>[2];
type Payer=Parameters<typeof initiateHubtelSandboxCollection>[1];
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000};
function guard(){if(!paymentRehearsalAllowed(process.env))throw Error('Disposable payment rehearsal required');}
// Claim the persisted intent before sending, commit the claim before network I/O.
// A crash or ambiguous outcome leaves the intent processing, not retryable.
// This rehearsal never uses implicit network transport or customer-supplied credentials.
export async function rehearseDurableHubtelDispatch(owner:string,intentId:string,payer:Payer,config:Config,transport:typeof fetch){
 guard();
 if(typeof transport!=='function'||!owner||!intentId)throw Error('Explicit rehearsal inputs required');
 const claim=await prisma.$transaction(async tx=>{
  const i=await tx.paymentIntent.findUnique({where:{id:intentId}});
  if(!i||i.userId!==owner||i.requestedByUserId!==owner||i.mode!=='sandbox'||i.provider!=='hubtel'||i.purpose!=='wallet_deposit'||i.direction!=='collection'||i.currency!=='GHS'||i.feeP!==0||i.amountP!==i.totalP||!i.walletId)throw Error('Owned sandbox wallet collection required');
  if(i.status!=='pending'||i.providerReference!==null)return null;
  const w=await tx.wallet.findUnique({where:{id:i.walletId},select:{userId:true,status:true,currency:true,type:true}});
  if(!w||w.userId!==owner||w.status!=='active'||w.currency!=='GHS'||w.type!=='main')throw Error('Active owned wallet required');
  const r=await tx.paymentIntent.updateMany({where:{id:i.id,userId:owner,status:'pending',providerReference:null},data:{status:'processing',providerMessage:'Synthetic dispatch claimed; reconcile original reference before any repeat'}});
  if(r.count!==1)return null;
  await tx.auditLog.create({data:{actorId:owner,actorName:'Synthetic payment rehearsal',actorRole:'customer',action:'payment.synthetic.dispatch_claimed',entityType:'payment_intent',entityId:i.id,detail:'One durable claim; no automatic dispatch retry'}});
  return i;
 },options);
 if(!claim)return {outcome:'not_dispatched' as const};
 let dispatch:Awaited<ReturnType<typeof initiateHubtelSandboxCollection>>;
 try{dispatch=await initiateHubtelSandboxCollection(claim,payer,config,transport);}
 catch{return {outcome:'unknown' as const};}
 if(dispatch.outcome!=='accepted'||!dispatch.providerReference)return {outcome:'unknown' as const};
 const providerReference=dispatch.providerReference;
 return prisma.$transaction(async tx=>{
  const changed=await tx.paymentIntent.updateMany({where:{id:claim.id,userId:owner,status:'processing',providerReference:null},data:{providerReference,providerMessage:'Synthetic provider accepted collection for processing'}});
  if(changed.count!==1)throw Error('Dispatch identity changed; reconcile original reference');
  await tx.auditLog.create({data:{actorId:owner,actorName:'Synthetic payment rehearsal',actorRole:'customer',action:'payment.synthetic.dispatch_bound',entityType:'payment_intent',entityId:claim.id,detail:'Provider acceptance bound; not settlement evidence'}});
  return {outcome:'accepted' as const,providerReference};
 },options);
}
