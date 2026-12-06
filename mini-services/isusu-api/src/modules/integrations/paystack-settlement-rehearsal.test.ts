import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed,prepareSyntheticWalletCollection} from './payment-settlement-rehearsal';
import {ingestSyntheticCollectionStatus,rehearsePaystackStatusSettlement} from './provider-evidence-rehearsal';
test('signed Paystack fixture requires independent status, records verified evidence and settles once',async()=>{
 assert.ok(paymentRehearsalAllowed(process.env));
 const owner='qa-payment-user',walletId='qa-payment-wallet',amountP=750;
 const key={id:'whk_fixture',secret:'whsec_synthetic_fixture_only'},now=Date.UTC(2026,11,6,12),ts=String(now/1000);
 try{
  const before=await prisma.wallet.findUniqueOrThrow({where:{id:walletId}});
  const i=await prepareSyntheticWalletCollection(owner,amountP,'qa-paystack-settlement-0001','paystack');
  await prisma.paymentIntent.update({where:{id:i.id},data:{status:'processing',providerReference:i.clientReference}});
  const data={domain:'test',status:'success',reference:i.clientReference,amount:amountP,currency:'GHS'};
  const raw=Buffer.from(JSON.stringify({event:'charge.success',data}));
  const header='t='+ts+',v1='+key.id+':'+createHmac('sha512',key.secret).update(ts+'.').update(raw).digest('hex');
  const cfg={mode:'sandbox' as const,apiKey:'sk_test_synthetic_fixture_only'};
  let calls=0;
  const mock=(d:unknown)=>(async()=>{calls++;return new Response(JSON.stringify({status:true,data:d}),{headers:{'content-type':'application/json'}});}) as typeof fetch;
  await assert.rejects(ingestSyntheticCollectionStatus(i.id,JSON.stringify({status:true,data})));
  await assert.rejects(rehearsePaystackStatusSettlement(i.id,raw,header+'0',[key],now,cfg,mock(data)));assert.equal(calls,0);
  await assert.rejects(rehearsePaystackStatusSettlement(i.id,raw,header,[key],now,cfg,mock({...data,amount:amountP+1})));
  assert.equal(await prisma.paymentProviderEvent.count({where:{paymentIntentId:i.id}}),0);
  assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP);
  const results=await Promise.allSettled([rehearsePaystackStatusSettlement(i.id,raw,header,[key],now,cfg,mock(data)),rehearsePaystackStatusSettlement(i.id,raw,header,[key],now,cfg,mock(data))]);
  assert.ok(results.some(r=>r.status==='fulfilled'));
  const replay=await rehearsePaystackStatusSettlement(i.id,raw,header,[key],now,cfg,mock(data));
  assert.equal(replay.event.replayed,true);assert.equal(replay.settlement.replayed,true);
  const event=await prisma.paymentProviderEvent.findUniqueOrThrow({where:{id:replay.event.id}});
  assert.equal(event.signatureStatus,'verified');assert.equal(event.statusCheckStatus,'verified');assert.equal(event.providerAmountP,amountP);
  assert.equal(await prisma.paymentProviderEvent.count({where:{paymentIntentId:i.id}}),1);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:i.id}}),1);
  assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP+amountP);
  assert.equal(await prisma.txn.count({where:{reference:replay.settlement.txnReference}}),1);
  const j=await prisma.journalEntry.findUniqueOrThrow({where:{entryNo:replay.settlement.journalEntryNo},include:{lines:true}});
  assert.deepEqual(j.lines.map(l=>[l.account,l.debitP,l.creditP]).sort(),[['1020 Mobile money settlement float',amountP,0],['2030 Member Wallet Liability',0,amountP]].sort());
 }finally{await prisma.$disconnect();}
});
