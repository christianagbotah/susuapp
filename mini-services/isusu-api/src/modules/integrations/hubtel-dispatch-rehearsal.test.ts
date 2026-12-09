import test from 'node:test';
import assert from 'node:assert/strict';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed,prepareSyntheticWalletCollection} from './payment-settlement-rehearsal';
import {rehearseUnboundHubtelSettlement} from './provider-evidence-rehearsal';
import {rehearseHubtelRecoveryBatch} from './hubtel-recovery-batch';
import {rehearseDurableHubtelDispatch} from './hubtel-dispatch-rehearsal';
test('durable dispatch claim prevents concurrent and ambiguous redispatch',async()=>{
 assert.ok(paymentRehearsalAllowed(process.env));
 const owner='qa-payment-user',walletId='qa-payment-wallet';
 const cfg={mode:'sandbox' as const,account:'1000000001',apiId:'fixture-id',apiKey:'fixture-key',callbackUrl:'https://staging.example.test/callback'};
 const payer={name:'Synthetic member',phone:'233240000001',network:'MTN' as const};
 try{
  const before=await prisma.wallet.findUniqueOrThrow({where:{id:walletId}});
  const i=await prepareSyntheticWalletCollection(owner,2500,'qa-dispatch-rehearsal-0001','hubtel');
  const ref='qa-dispatch-'+i.clientReference;
  let calls=0;
  const mock=(async(_url,init)=>{calls++;const payload=JSON.parse(String(init?.body));assert.equal(payload.ClientReference,i.clientReference);const stored=await prisma.paymentIntent.findUniqueOrThrow({where:{id:i.id}});assert.equal(stored.status,'processing');assert.equal(stored.providerReference,null);return new Response(JSON.stringify({ResponseCode:'0001',Data:{TransactionId:ref,ClientReference:i.clientReference}}),{headers:{'content-type':'application/json'}});}) as typeof fetch;
  await assert.rejects(rehearseDurableHubtelDispatch('foreign',i.id,payer,cfg,mock));assert.equal(calls,0);
  const results=await Promise.allSettled([rehearseDurableHubtelDispatch(owner,i.id,payer,cfg,mock),rehearseDurableHubtelDispatch(owner,i.id,payer,cfg,mock)]);
  assert.ok(results.some(r=>r.status==='fulfilled'&&r.value.outcome==='accepted'));assert.equal(calls,1);
  assert.equal((await rehearseDurableHubtelDispatch(owner,i.id,payer,cfg,mock)).outcome,'not_dispatched');assert.equal(calls,1);
  const bound=await prisma.paymentIntent.findUniqueOrThrow({where:{id:i.id}});assert.equal(bound.providerReference,ref);assert.equal(bound.status,'processing');
  const unknown=await prepareSyntheticWalletCollection(owner,2500,'qa-dispatch-rehearsal-0002','hubtel');
  let timeouts=0;const timeout=(async()=>{timeouts++;throw Error('fixture timeout');}) as typeof fetch;
  assert.equal((await rehearseDurableHubtelDispatch(owner,unknown.id,payer,cfg,timeout)).outcome,'unknown');
  assert.equal((await rehearseDurableHubtelDispatch(owner,unknown.id,payer,cfg,timeout)).outcome,'not_dispatched');assert.equal(timeouts,1);
  const pending=await prisma.paymentIntent.findUniqueOrThrow({where:{id:unknown.id}});assert.equal(pending.status,'processing');assert.equal(pending.providerReference,null);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:{in:[i.id,unknown.id]}}}),0);
  assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP);
  const recoveredRef='qa-recovery-'+unknown.clientReference;
  const d={status:'Paid',transactionId:recoveredRef,clientReference:unknown.clientReference,amount:25,currencyCode:'GHS'};
  const lookup=(data:unknown)=>(async(url,init)=>{assert.ok(String(url).endsWith('clientReference='+unknown.clientReference));assert.equal(init?.method,'GET');return new Response(JSON.stringify({responseCode:'0000',data}),{headers:{'content-type':'application/json'}});}) as typeof fetch;
  for(const bad of [{...d,currencyCode:null},{...d,clientReference:undefined},{...d,amount:25.01},{...d,status:'Unpaid'}])await assert.rejects(rehearseUnboundHubtelSettlement(unknown.id,cfg,lookup(bad)));
  assert.equal((await prisma.paymentIntent.findUniqueOrThrow({where:{id:unknown.id}})).providerReference,null);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:unknown.id}}),0);
  const results2=await Promise.allSettled([rehearseUnboundHubtelSettlement(unknown.id,cfg,lookup(d)),rehearseUnboundHubtelSettlement(unknown.id,cfg,lookup(d))]);
  assert.ok(results2.some(r=>r.status==='fulfilled'));
  const replay=await rehearseUnboundHubtelSettlement(unknown.id,cfg,lookup(d));assert.equal(replay.settlement.replayed,true);
  assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP+2500);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:unknown.id}}),1);
  assert.equal(await prisma.paymentProviderEvent.count({where:{paymentIntentId:unknown.id,statusCheckStatus:'verified'}}),1);
  assert.equal((await rehearseDurableHubtelDispatch(owner,unknown.id,payer,cfg,timeout)).outcome,'not_dispatched');assert.equal(timeouts,1);

  // A separate bounded recovery pass finds the original claimed intents after
  // interruption. Neither a pending fixture nor a processing row without the
  // dispatch claim can cause a provider call.
  const lost=await prepareSyntheticWalletCollection(owner,1250,'qa-dispatch-rehearsal-0003','hubtel');
  assert.equal((await rehearseDurableHubtelDispatch(owner,lost.id,payer,cfg,timeout)).outcome,'unknown');
  const unrelated=await prepareSyntheticWalletCollection(owner,1250,'qa-dispatch-rehearsal-0004','hubtel');
  await prisma.paymentIntent.update({where:{id:unrelated.id},data:{status:'processing'}});
  const seen:string[]=[];
  const batchLookup=(lostPaid:boolean)=>(async(url,init)=>{
   const client=new URL(String(url)).searchParams.get('clientReference');
   assert.equal(init?.method,'GET');assert.ok(client===i.clientReference||client===lost.clientReference);
   seen.push(client!);
   return new Response(JSON.stringify({responseCode:'0000',data:{status:client===lost.clientReference&&!lostPaid?'Unpaid':'Paid',transactionId:client===i.clientReference?ref:'qa-batch-'+client,clientReference:client,amount:client===i.clientReference?25:12.5,currencyCode:'GHS'}}),{headers:{'content-type':'application/json'}});
  }) as typeof fetch;
  await assert.rejects(rehearseHubtelRecoveryBatch(cfg,batchLookup(false),21));
  const runPass=async(paid:boolean)=>{let cursor:string|undefined,attempted=0,settled=0,deferred=0,skipped=0;
   for(let page=0;page<20;page++){const result=await rehearseHubtelRecoveryBatch(cfg,batchLookup(paid),1,cursor);assert.equal(result.scanned,result.attempted+result.skipped);assert.equal(result.attempted,result.settled+result.deferred);attempted+=result.attempted;settled+=result.settled;deferred+=result.deferred;skipped+=result.skipped;if(!result.nextCursor)return {attempted,settled,deferred,skipped};cursor=result.nextCursor;}throw Error('Recovery cursor failed to finish');};
  const pass=await runPass(false);assert.equal(pass.attempted,2);assert.equal(pass.settled,1);assert.equal(pass.deferred,1);assert.ok(pass.skipped>=1);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:lost.id}}),0);
  assert.equal((await prisma.paymentIntent.findUniqueOrThrow({where:{id:lost.id}})).status,'processing');
  const next=await runPass(true);assert.equal(next.attempted,1);assert.equal(next.settled,1);
  assert.equal((await runPass(true)).attempted,0);
  assert.equal(seen.filter(x=>x===i.clientReference).length,1);assert.equal(seen.filter(x=>x===lost.clientReference).length,2);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:{in:[i.id,lost.id]}}}),2);
  assert.equal(await prisma.paymentSettlement.count({where:{paymentIntentId:unrelated.id}}),0);
  assert.equal((await prisma.wallet.findUniqueOrThrow({where:{id:walletId}})).balanceP,before.balanceP+2500+2500+1250);
  assert.equal(await prisma.auditLog.count({where:{entityId:lost.id,action:'payment.synthetic.recovery_attempted'}}),2);
  assert.equal(await prisma.auditLog.count({where:{entityId:lost.id,action:'payment.synthetic.recovery_deferred'}}),1);
  assert.equal(await prisma.auditLog.count({where:{entityId:lost.id,action:'payment.synthetic.recovery_settled'}}),1);
  assert.equal((await rehearseDurableHubtelDispatch(owner,lost.id,payer,cfg,timeout)).outcome,'not_dispatched');assert.equal(timeouts,2);

 }finally{await prisma.$disconnect();}
});
