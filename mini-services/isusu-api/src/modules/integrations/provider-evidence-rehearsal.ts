import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed,settleSyntheticWalletCollection} from './payment-settlement-rehearsal';
import {projectCollectionStatus} from './provider-collection-status';
import {queryHubtelSandboxCollectionStatus,queryUnboundHubtelSandboxCollectionStatus} from './hubtel-sandbox-status-client';
import {requirePaystackHintBinding,recoverRecordedPaystackHint} from './paystack-callback-evidence';
import {authenticatePaystackSandboxHint,verifyPaystackSandboxCollection} from './paystack-signed-status';
type Proof=ReturnType<typeof projectCollectionStatus>;
type Config=Parameters<typeof queryHubtelSandboxCollectionStatus>[1];
function guard(){if(!paymentRehearsalAllowed(process.env))throw Error('Disposable payment rehearsal required');}
async function persistProof(intentId:string,proof:Proof,signatureStatus:'verified'|'not_supported'='not_supported'){
 if((proof.provider==='hubtel'&&signatureStatus!=='not_supported')||(proof.provider==='paystack'&&signatureStatus!=='verified'))throw Error('Provider signature evidence mismatch');
 guard();
 return prisma.$transaction(async tx=>{
  const i=await tx.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
  if(!['processing','success'].includes(i.status)||i.mode!=='sandbox'||!['hubtel','paystack'].includes(i.provider)||i.direction!=='collection'||i.purpose!=='wallet_deposit'||i.currency!=='GHS'||i.feeP!==0||i.amountP!==i.totalP||i.provider!==proof.provider||i.clientReference!==proof.clientReference||i.providerReference!==proof.providerReference||i.totalP!==proof.providerAmountP||proof.providerCurrency!=='GHS'||proof.providerStatus!==(i.provider==='hubtel'?'Paid':'success'))throw Error('Collection changed or proof mismatch');
  const prior=await tx.paymentProviderEvent.findUnique({where:{dedupeKey:proof.dedupeKey}});
  if(prior){
   if(prior.paymentIntentId!==i.id||prior.provider!==proof.provider||prior.clientReference!==proof.clientReference||prior.providerReference!==proof.providerReference||prior.providerStatus!==proof.providerStatus||prior.providerAmountP!==proof.providerAmountP||prior.providerCurrency!==proof.providerCurrency||prior.signatureStatus!==signatureStatus||prior.statusCheckStatus!=='verified'||!prior.processedAt||prior.attempts<1)throw Error('Conflicting stored evidence');
   return {id:prior.id,replayed:true};
  }
  if(i.status!=='processing')throw Error('New evidence not accepted for completed rehearsal');
  const event=await tx.paymentProviderEvent.create({data:{...proof,paymentIntentId:i.id,eventType:'collection.status',signatureStatus}});
  await tx.paymentProviderEvent.update({where:{id:event.id},data:{statusCheckStatus:'verified',processedAt:new Date(),attempts:1}});
  await tx.paymentIntent.update({where:{id:i.id},data:{lastProviderCheckAt:new Date()}});
  return {id:event.id,replayed:false};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000});
}

// Raw input is accepted only inside the disposable rehearsal, never via a registered route.
export async function ingestSyntheticCollectionStatus(intentId:string,rawBody:string){
 guard();
 const i=await prisma.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
 if(i.provider!=='hubtel')throw Error('Hubtel fixture required');
 return persistProof(intentId,projectCollectionStatus(i,rawBody));
}
// Full mock-transport workflow. Transport is mandatory; no default real network call.
// The network/status check completes before starting a database transaction.
// The transaction rechecks immutable identity and economics before persisting proof.
export async function rehearseHubtelStatusSettlement(intentId:string,config:Config,transport:typeof fetch){
 guard();
 if(typeof transport!=='function')throw Error('Explicit rehearsal transport required');
 const i=await prisma.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
 if(!['processing','success'].includes(i.status))throw Error('Collection not eligible for status check');
 const proof=await queryHubtelSandboxCollectionStatus(i,config,transport);
 const event=await persistProof(intentId,proof);
 const settlement=await settleSyntheticWalletCollection(intentId,event.id);
 return {event,settlement};
}

// Synthetic-only lifecycle: verify raw callback then independently query provider status.
// Persist only normalized status proof, not raw webhook, secret, or untrusted extras.
// Verify raw bytes once at admission. Store only the first normalized authenticated
// hint; re-signed deliveries for the same immutable terms do not replace evidence.
// This is internal rehearsal infrastructure, not a public callback route.
export async function recordSyntheticPaystackCallback(intentId:string,raw:Buffer,header:string,keys:Parameters<typeof authenticatePaystackSandboxHint>[2],nowMs:number){
 guard();
 const hint=authenticatePaystackSandboxHint(raw,header,keys,nowMs);
 return prisma.$transaction(async tx=>{
  const i=await tx.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
  const data=requirePaystackHintBinding(i,hint);
  const prior=await tx.paystackCallbackEvidence.findUnique({where:{paymentIntentId:i.id}});
  if(prior){recoverRecordedPaystackHint(i,prior,new Date());return {id:prior.id,replayed:true};}
  const row=await tx.paystackCallbackEvidence.create({data});
  return {id:row.id,replayed:false};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000});
}
// Resume independently of the original callback bytes or signing secret. The
// stored hint is not payment proof; every attempt still requires an independent
// authenticated status lookup and the existing exactly-once settlement boundary.
export async function recoverSyntheticPaystackCallback(intentId:string,config:Parameters<typeof verifyPaystackSandboxCollection>[2],transport:typeof fetch){
 guard();if(typeof transport!=='function')throw Error('Explicit rehearsal transport required');
 const i=await prisma.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
 const row=await prisma.paystackCallbackEvidence.findUniqueOrThrow({where:{paymentIntentId:intentId}});
 const hint=recoverRecordedPaystackHint(i,row,new Date());
 const {callbackPayloadHash,signatureStatus,authorization,...proof}=await verifyPaystackSandboxCollection(i,hint,config,transport);
 if(authorization!=='not_authorized'||callbackPayloadHash!==row.payloadHash)throw Error('Stored hint binding invalid');
 const event=await persistProof(intentId,proof,signatureStatus);
 const settlement=await settleSyntheticWalletCollection(intentId,event.id);
 return {event,settlement};
}
export async function rehearsePaystackStatusSettlement(intentId:string,raw:Buffer,header:string,keys:Parameters<typeof authenticatePaystackSandboxHint>[2],nowMs:number,config:Parameters<typeof verifyPaystackSandboxCollection>[2],transport:typeof fetch){
 guard();
 await recordSyntheticPaystackCallback(intentId,raw,header,keys,nowMs);
 return recoverSyntheticPaystackCallback(intentId,config,transport);
}

// Recovery is read-only at the provider and cannot dispatch a second collection.
// Exact original client reference, amount, currency and new provider identity must
// all match before the durable binding is made.
export async function rehearseUnboundHubtelSettlement(intentId:string,config:Config,transport:typeof fetch){
 guard();
 if(typeof transport!=='function')throw Error('Explicit rehearsal transport required');
 const i=await prisma.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
 if(!['processing','success'].includes(i.status)||i.provider!=='hubtel'||i.mode!=='sandbox'||i.direction!=='collection'||i.purpose!=='wallet_deposit'||i.currency!=='GHS'||i.feeP!==0||i.totalP!==i.amountP)throw Error('Eligible sandbox collection required');
 if(i.providerReference)return rehearseHubtelStatusSettlement(intentId,config,transport);
 const proof=await queryUnboundHubtelSandboxCollectionStatus(i,config,transport);
 await prisma.$transaction(async tx=>{
  const current=await tx.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
  if(!['processing','success'].includes(current.status)||current.provider!=='hubtel'||current.mode!=='sandbox'||current.direction!=='collection'||current.purpose!=='wallet_deposit'||current.clientReference!==proof.clientReference||current.currency!==proof.providerCurrency||current.totalP!==proof.providerAmountP||current.feeP!==0||current.amountP!==current.totalP)throw Error('Original collection changed');
  if(current.providerReference!==null){if(current.providerReference!==proof.providerReference)throw Error('Conflicting provider identity');return;}
  if(current.status!=='processing')throw Error('Unbound collection is not processing');
  const changed=await tx.paymentIntent.updateMany({where:{id:current.id,status:'processing',providerReference:null},data:{providerReference:proof.providerReference,providerMessage:'Synthetic original-reference status recovery'}});
  if(changed.count!==1)throw Error('Collection changed; reconcile original reference');
  await tx.auditLog.create({data:{actorId:current.userId,actorName:'Synthetic payment rehearsal',actorRole:'customer',action:'payment.synthetic.recovery_bound',entityType:'payment_intent',entityId:current.id,detail:'Original client reference and provider status confirmed; no redispatch'}});
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000});
 const event=await persistProof(intentId,proof);
 const settlement=await settleSyntheticWalletCollection(intentId,event.id);
 return {event,settlement};
}
