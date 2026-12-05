import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed,settleSyntheticWalletCollection} from './payment-settlement-rehearsal';
import {projectCollectionStatus} from './provider-collection-status';
import {queryHubtelSandboxCollectionStatus} from './hubtel-sandbox-status-client';
type Proof=ReturnType<typeof projectCollectionStatus>;
type Config=Parameters<typeof queryHubtelSandboxCollectionStatus>[1];
function guard(){if(!paymentRehearsalAllowed(process.env))throw Error('Disposable payment rehearsal required');}
async function persistProof(intentId:string,proof:Proof){
 guard();
 return prisma.$transaction(async tx=>{
  const i=await tx.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
  if(!['processing','success'].includes(i.status)||i.mode!=='sandbox'||i.provider!=='hubtel'||i.direction!=='collection'||i.purpose!=='wallet_deposit'||i.currency!=='GHS'||i.feeP!==0||i.amountP!==i.totalP||i.provider!==proof.provider||i.clientReference!==proof.clientReference||i.providerReference!==proof.providerReference||i.totalP!==proof.providerAmountP||proof.providerCurrency!=='GHS'||proof.providerStatus!=='Paid')throw Error('Collection changed or proof mismatch');
  const prior=await tx.paymentProviderEvent.findUnique({where:{dedupeKey:proof.dedupeKey}});
  if(prior){
   if(prior.paymentIntentId!==i.id||prior.provider!==proof.provider||prior.clientReference!==proof.clientReference||prior.providerReference!==proof.providerReference||prior.providerStatus!==proof.providerStatus||prior.providerAmountP!==proof.providerAmountP||prior.providerCurrency!==proof.providerCurrency||prior.signatureStatus!=='not_supported'||prior.statusCheckStatus!=='verified'||!prior.processedAt||prior.attempts<1)throw Error('Conflicting stored evidence');
   return {id:prior.id,replayed:true};
  }
  if(i.status!=='processing')throw Error('New evidence not accepted for completed rehearsal');
  const event=await tx.paymentProviderEvent.create({data:{...proof,paymentIntentId:i.id,eventType:'collection.status',signatureStatus:'not_supported'}});
  await tx.paymentProviderEvent.update({where:{id:event.id},data:{statusCheckStatus:'verified',processedAt:new Date(),attempts:1}});
  await tx.paymentIntent.update({where:{id:i.id},data:{lastProviderCheckAt:new Date()}});
  return {id:event.id,replayed:false};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000});
}

// Raw input is accepted only inside the disposable rehearsal, never via a registered route.
export async function ingestSyntheticCollectionStatus(intentId:string,rawBody:string){
 guard();
 const i=await prisma.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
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
