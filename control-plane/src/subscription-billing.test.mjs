import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialBilling} from './subscription-billing.mjs';
const claimId='00000000-0000-4000-8000-000000000100',approvalId='00000000-0000-4000-8000-000000000101',reference='ISU-BIL-'+'A'.repeat(24);
const checkoutId='fixture-session';
function fixture(){
 let row={id:claimId,reference,amount_p:39900,state:'claimed',created_at:'2026-12-01T00:00:00Z',checkout_id:null};
 const store={claim:async()=> 'new_claim',read:async()=>({...row}),checkout:async(i,s)=>{row={...row,state:'checkout_ready',checkout_id:s};return row.state},review:async()=>{row={...row,state:'review_required'};return row.state},paid:async(i,p)=>{row={...row,state:'verified_payment',transaction_id:p.transactionId,gross_p:p.grossP,fee_p:p.feeP,net_p:p.netP,payment_method:p.paymentMethod,verified_at:'2026-12-01T01:00:00Z'};return row.state}};
 const provider={initiate:async()=>({status:'checkout_ready',reference,checkoutId,url:'https://pay.hubtel.com/'+checkoutId}),lookup:async()=>({status:'verified_payment',reference,amountP:39900,currency:'GHS',transactionId:'test-transaction',grossP:40000,feeP:100,netP:39900,paymentMethod:'card'})};
 return {store,provider,clock:()=>Date.parse('2026-12-01T01:00:00Z')};
}
const input={claimId,approvalId,reference};
test('checkout and payment require exact persisted states',async()=>{
 const f=fixture(),b=commercialBilling(f);
 assert.equal((await b.initiate(input)).state,'checkout_ready');
 assert.equal((await b.reconcile(claimId)).state,'verified_payment');
});
test('unconfirmed checkout is never returned as payable',async()=>{
 for(const outcome of ['claimed','checkout_ready']){
  const f=fixture();f.store.checkout=async()=>outcome;
  assert.equal((await commercialBilling(f).initiate(input)).state,'review_required');
 }
 const f=fixture();f.store.checkout=async()=> 'claimed';f.store.review=async()=> 'claimed';
 await assert.rejects(commercialBilling(f).initiate(input),/review not confirmed/);
});
test('unknown claim and unconfirmed payment cannot become verified',async()=>{
 const f=fixture();f.store.claim=async()=> 'unknown';
 await assert.rejects(commercialBilling(f).initiate(input),/Unconfirmed billing claim/);
 for(const outcome of ['claimed','verified_payment']){
  const g=fixture();await commercialBilling(g).initiate(input);g.store.paid=async()=>outcome;
  await assert.rejects(commercialBilling(g).reconcile(claimId),/not confirmed/);
 }
});

test('settlement requires full exact provider receipt readback, not merely a verified status',async()=>{
 for(const [key,value] of [['transaction_id','other-transaction'],['gross_p',40100],['fee_p',200],['net_p',39800],['payment_method','cash'],['verified_at',null]]){
  const f=fixture(),original=f.store.read;
  f.store.read=async i=>{const r=await original(i);return r.state==='verified_payment'?{...r,[key]:value}:r;};
  await commercialBilling(f).initiate(input);
  await assert.rejects(commercialBilling(f).reconcile(claimId),/not confirmed|Invalid stored collection identity/);
 }
});
test('verified replay checks all durable receipt fields without making a provider request',async()=>{
 const f=fixture(),b=commercialBilling(f);
 await b.initiate(input);await b.reconcile(claimId);
 f.provider.lookup=async()=>{throw Error('Unexpected provider call');};
 assert.deepEqual(await b.reconcile(claimId),{state:'verified_payment',replayed:true,activation:'disabled'});
 const original=f.store.read;
 f.store.read=async i=>({...await original(i),transaction_id:null});
 await assert.rejects(b.reconcile(claimId),/Invalid stored collection identity/);
});
