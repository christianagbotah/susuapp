import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed,prepareSyntheticWalletCollection,settleSyntheticWalletCollection} from './payment-settlement-rehearsal';
test('isolated PostgreSQL wallet collection lifecycle, exact balance and concurrent replay',async()=>{
 assert.ok(paymentRehearsalAllowed(process.env));
 assert.equal(paymentRehearsalAllowed({...process.env,NODE_ENV:'production'}),false);
 assert.equal(paymentRehearsalAllowed({...process.env,ISUSU_SYNTHETIC_PAYMENT_REHEARSAL:'0'}),false);
 const userId='qa-payment-user',walletId='qa-payment-wallet',key='qa-wallet-rehearsal-0001',amountP=1234;
 try{
  const before=await prisma.wallet.findUniqueOrThrow({where:{id:walletId}});
  const i=await prepareSyntheticWalletCollection(userId,amountP,key,'hubtel');
  assert.equal(i.replayed,false);
  assert.equal((await prepareSyntheticWalletCollection(userId,amountP,key,'hubtel')).id,i.id);
  await assert.rejects(prepareSyntheticWalletCollection(userId,amountP+1,key,'hubtel'));
  await assert.rejects(prepareSyntheticWalletCollection('nonexistent-fixture',amountP,key,'hubtel'));
  assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP);
  const providerReference='qa-rehearsal-'+i.clientReference;
  await prisma.paymentIntent.update({where:{id:i.id},data:{status:'processing',providerReference}});
  const makeEvent=async(amount:number,label:string)=>{
   const digest=createHash('sha256').update(i.id+label).digest('hex');
   const e=await prisma.paymentProviderEvent.create({data:{paymentIntentId:i.id,provider:'hubtel',dedupeKey:digest,eventType:'collection.status',clientReference:i.clientReference,providerReference,providerStatus:'Paid',providerAmountP:amount,providerCurrency:'GHS',payloadHash:digest,signatureStatus:'not_supported'}});
   return prisma.paymentProviderEvent.update({where:{id:e.id},data:{statusCheckStatus:'verified',processedAt:new Date(),attempts:1}});
  };
  const wrong=await makeEvent(amountP+1,'mismatch');
  await assert.rejects(settleSyntheticWalletCollection(i.id,wrong.id));
  assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP);
  const e=await makeEvent(amountP,'matching');
  const results=await Promise.allSettled([settleSyntheticWalletCollection(i.id,e.id),settleSyntheticWalletCollection(i.id,e.id)]);
  assert.ok(results.some(r=>r.status==='fulfilled'));
  const replay=await settleSyntheticWalletCollection(i.id,e.id);
  assert.equal(replay.replayed,true);
  const after=await prisma.wallet.findUniqueOrThrow({where:{id:walletId}});
  assert.equal(after.balanceP,before.balanceP+amountP);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:i.id}}),1);
  assert.equal(await prisma.txn.count({where:{reference:replay.txnReference}}),1);
  const j=await prisma.journalEntry.findUniqueOrThrow({where:{entryNo:replay.journalEntryNo},include:{lines:true}});
  assert.equal(j.source,'wallet_deposit:'+i.reference);
  assert.deepEqual(j.lines.map(l=>[l.account,l.debitP,l.creditP]).sort(),[['1020 Mobile money settlement float',amountP,0],['2030 Member Wallet Liability',0,amountP]].sort());
  assert.equal((await prisma.paymentIntent.findUniqueOrThrow({where:{id:i.id}})).status,'success');
 }finally{await prisma.$disconnect();}
});
