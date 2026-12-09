import test from 'node:test';import assert from 'node:assert/strict';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {rehearseRefundSettlement} from './refund-settlement-rehearsal';
test('reviewed partial refund posts once with original deposit unchanged',async()=>{
 assert.ok(paymentRehearsalAllowed(process.env));
 try{
 const r=await prisma.paymentRefundReview.findUniqueOrThrow({where:{id:'qa-refund-partial'},include:{paymentIntent:true}}),i=r.paymentIntent,accountant=r.reviewedBy!,walletId=i.walletId!;
 const before=await prisma.wallet.findUniqueOrThrow({where:{id:walletId}}),fixture={fixture:'isusu-refund-v1',mode:'sandbox',provider:i.provider,requestId:r.requestId,originalProviderReference:i.providerReference,refundReference:'qa-partial-refund-1',status:'refunded',amountP:r.amountP,currency:'GHS'};
 let calls=0;
 const lookup=(patch:object={})=>async(id:string)=>{calls++;assert.equal(id,r.requestId);return JSON.stringify({...fixture,...patch});};
 await assert.rejects(rehearseRefundSettlement(r.id,r.preparedBy,lookup()));assert.equal(calls,0);
 for(const patch of [{amountP:401},{status:'pending'},{originalProviderReference:'foreign'}])await assert.rejects(rehearseRefundSettlement(r.id,accountant,lookup(patch)));
 assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP);
 const results=await Promise.allSettled([rehearseRefundSettlement(r.id,accountant,lookup()),rehearseRefundSettlement(r.id,accountant,lookup())]);assert.ok(results.some(x=>x.status==='fulfilled'));
 const replay=await rehearseRefundSettlement(r.id,accountant,lookup());assert.equal(replay.replayed,true);
 assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP-r.amountP);
 assert.equal(await prisma.paymentRefundSettlement.count({where:{reviewId:r.id}}),1);
 assert.equal(await prisma.txn.count({where:{reference:replay.record.transactionRef}}),1);
 assert.equal((await prisma.paymentIntent.findUniqueOrThrow({where:{id:i.id}})).status,'success');
 assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:i.id}}),1);
 await assert.rejects(rehearseRefundSettlement(r.id,accountant,lookup({refundReference:'qa-conflicting-refund'})));
 await assert.rejects(prisma.paymentRefundSettlement.update({where:{id:replay.record.id},data:{amountP:1}}));
 }finally{await prisma.$disconnect();}
});
