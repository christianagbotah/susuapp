import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {projectCollectionStatus} from './provider-collection-status';
// CI-only boundary for mocked authenticated status responses. Not exposed as a route.
export async function ingestSyntheticCollectionStatus(intentId:string,rawBody:string){
 if(!paymentRehearsalAllowed(process.env))throw Error('Disposable payment rehearsal required');
 return prisma.$transaction(async tx=>{
  const i=await tx.paymentIntent.findUniqueOrThrow({where:{id:intentId}});
  if(!['processing','success'].includes(i.status))throw Error('Collection not eligible for evidence');
  const proof=projectCollectionStatus(i,rawBody);
  // Hubtel uses status re-check rather than a production callback signature.
  // Paystack callback signature handling is intentionally not simulated here.
  if(proof.provider!=='hubtel')throw Error('Hubtel-only ingestion rehearsal');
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
