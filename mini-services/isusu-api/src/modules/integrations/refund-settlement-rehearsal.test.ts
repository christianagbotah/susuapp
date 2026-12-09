import test from 'node:test';import assert from 'node:assert/strict';
import {prisma} from '../../data/persistence';
import {createHmac} from 'node:crypto';
import {rehearsePaystackStatusSettlement} from './provider-evidence-rehearsal';
import {paymentRehearsalAllowed,prepareSyntheticWalletCollection} from './payment-settlement-rehearsal';
import {rehearseRefundSettlement} from './refund-settlement-rehearsal';
test('reviewed partial refund posts once with original deposit unchanged',async()=>{
 assert.ok(paymentRehearsalAllowed(process.env));
 try{
 // Existing Hubtel partial review is an investigation, not an executable refund.
 const hubtel=await prisma.paymentRefundReview.findUniqueOrThrow({where:{id:'qa-refund-partial'}});
 let deniedCalls=0;await assert.rejects(rehearseRefundSettlement(hubtel.id,hubtel.reviewedBy!,async()=>{deniedCalls++;return '{}';}));assert.equal(deniedCalls,0);
 const i0=await prepareSyntheticWalletCollection('qa-payment-user',1000,'qa-paystack-refund-source-0001','paystack');
 await prisma.paymentIntent.update({where:{id:i0.id},data:{status:'processing',providerReference:i0.clientReference}});
 const key={id:'whk_fixture',secret:'whsec_synthetic_fixture_only'},now=Date.now(),ts=String(Math.floor(now/1000)),data={domain:'test',status:'success',reference:i0.clientReference,amount:1000,currency:'GHS'},raw=Buffer.from(JSON.stringify({event:'charge.success',data}));
 const header='t='+ts+',v1='+key.id+':'+createHmac('sha512',key.secret).update(ts+'.').update(raw).digest('hex');
 await rehearsePaystackStatusSettlement(i0.id,raw,header,[key],now,{mode:'sandbox',apiKey:'sk_test_synthetic_fixture_only'},(async()=>new Response(JSON.stringify({status:true,data}),{headers:{'content-type':'application/json'}})) as typeof fetch);
 const maker=await prisma.user.findFirstOrThrow({where:{role:'admin'},orderBy:{id:'asc'}}),checker=await prisma.user.findFirstOrThrow({where:{role:'accountant'},orderBy:{id:'asc'}});
 const pending=await prisma.paymentRefundReview.create({data:{paymentIntentId:i0.id,requestId:'qa-paystack-refund-review-0001',amountP:400,reasonCode:'customer_request',preparedBy:maker.id}});
 const r=await prisma.paymentRefundReview.update({where:{id:pending.id},data:{status:'reviewed',reviewedBy:checker.id,reviewedAt:new Date(),decisionCode:'evidence_reviewed'},include:{paymentIntent:true}}),i=r.paymentIntent,accountant=r.reviewedBy!,walletId=i.walletId!;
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
