import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentReconciliationEvidence,PaymentEvidenceRow} from './payment-reconciliation-evidence';
const now=new Date('2026-12-05T00:00:00Z');
const event={provider:'hubtel',clientReference:'QA1',providerReference:'P1',providerStatus:'Paid',providerAmountP:1000,providerCurrency:'GHS',signatureStatus:'not_supported',statusCheckStatus:'verified',processedAt:now,attempts:1};
const row:PaymentEvidenceRow={id:'1',reference:'REF1',clientReference:'QA1',provider:'hubtel',providerReference:'P1',mode:'sandbox',direction:'collection',purpose:'wallet_deposit',status:'success',userId:'u',walletId:'w',amountP:1000,feeP:0,totalP:1000,currency:'GHS',settledAt:now,events:[event],settlement:{userId:'u',walletId:'w',amountP:1000,feeP:0,totalP:1000,txn:{userId:'u',type:'deposit',status:'completed',amountP:1000,currency:'GHS'},journalEntry:{source:'wallet_deposit:REF1',lines:[{account:'1020 Mobile money settlement float',debitP:1000,creditP:0},{account:'2030 Member Wallet Liability',debitP:0,creditP:1000}]}}};
test('recorded links only, separate modes, no authorization or identity disclosure',()=>{const r=paymentReconciliationEvidence([row,{...row,id:'2',mode:'live',status:'pending',settledAt:null,events:[],settlement:null}],now);assert.equal(r.buckets[0].recordedLinkMatches,1);assert.equal(r.buckets[1].unresolved,1);assert.equal(r.authorization,'not_authorized');assert.equal(r.total,2);assert.ok(!JSON.stringify(r).includes('REF1'));});
test('missing or mismatched evidence never matches',()=>{for(const bad of [{...row,settlement:null},{...row,providerReference:null},{...row,events:[{...event,signatureStatus:'invalid'}]},{...row,events:[{...event,providerAmountP:999}]},{...row,settlement:{...row.settlement!,journalEntry:{source:'other',lines:[]}}},{...row,status:'failed'}])assert.equal(paymentReconciliationEvidence([bad],now).buckets[0].exceptions,1);});
test('verified payment without settlement remains an exception, not success',()=>{const r=paymentReconciliationEvidence([{...row,status:'processing',settlement:null,settledAt:null}],now);assert.equal(r.buckets[0].exceptions,1);assert.equal(r.buckets[0].recordedLinkMatches,0);});
test('empty and incomplete evidence are distinct',()=>{assert.equal(paymentReconciliationEvidence([],now).coverage,'empty');assert.throws(()=>paymentReconciliationEvidence([row,row],now));assert.throws(()=>paymentReconciliationEvidence([{...row,events:Array(101).fill(event)}],now));assert.throws(()=>paymentReconciliationEvidence([{...row,mode:'unknown'}],now));});

test('callback recovery reports only aggregate recorded evidence and separates missing status from unsettled verified payment',()=>{
 const callback={paymentIntentId:'1',clientReference:'QA1',amountP:1000,currency:'GHS',payloadHash:'a'.repeat(64),receivedAt:new Date('2026-12-04T00:00:00Z')};
 const pending:PaymentEvidenceRow={...row,provider:'paystack',providerReference:'QA1',status:'processing',settledAt:null,settlement:null,events:[],paystackCallback:callback};
 const verified={...event,provider:'paystack',providerReference:'QA1',providerStatus:'success',signatureStatus:'verified'};
 const summarize=(r:PaymentEvidenceRow)=>paymentReconciliationEvidence([r],now).callbackRecovery;
 assert.deepEqual(summarize(pending),{recorded:1,awaitingStatus:1,verifiedAwaitingSettlement:0,settled:0,exceptions:0});
 assert.equal(summarize({...pending,events:[verified]}).verifiedAwaitingSettlement,1);
 assert.equal(summarize({...pending,status:'success',settledAt:now,settlement:row.settlement,events:[verified]}).settled,1);
 for(const bad of [{...pending,mode:'live'},{...pending,status:'failed'},{...pending,paystackCallback:{...callback,amountP:1001}},{...pending,paystackCallback:{...callback,receivedAt:new Date('2027-01-01')}}])assert.equal(summarize(bad).exceptions,1);
 const report=paymentReconciliationEvidence([pending],now);assert.ok(!JSON.stringify(report).includes(callback.payloadHash));assert.ok(!JSON.stringify(report).includes('QA1'));
});
