import test from 'node:test';
import assert from 'node:assert/strict';
import {projectCollectionStatus,projectUnboundHubtelCollectionStatus} from './provider-collection-status';
const i={provider:'hubtel',clientReference:'QA123',providerReference:'tx-1',totalP:1234,currency:'GHS',direction:'collection',purpose:'wallet_deposit',mode:'sandbox'};
const data={Status:'Paid',TransactionId:'tx-1',ClientReference:'QA123',Amount:12.34,Currency:'GHS'};
const raw=(d:unknown)=>JSON.stringify({ResponseCode:'0000',Data:d});
test('Hubtel projection hashes raw evidence and deduplicates equivalent paid responses',()=>{const a=projectCollectionStatus(i,raw(data)),b=projectCollectionStatus(i,raw({...data,Extra:'ignored'}));assert.equal(a.providerAmountP,1234);assert.equal(a.dedupeKey,b.dedupeKey);assert.notEqual(a.payloadHash,b.payloadHash);assert.ok(!JSON.stringify(a).includes('ignored'));});
test('rejects unknown, pending, ambiguous, wrong amount, wrong currency and foreign references',()=>{for(const d of [{...data,Status:'Unpaid'},{...data,Status:undefined},{...data,Status:'Paid',status:'Failed'},{...data,Amount:12.341},{...data,Currency:'USD'},{...data,Currency:undefined},{...data,TransactionId:'other'},{...data,ClientReference:'other'}])assert.throws(()=>projectCollectionStatus(i,raw(d)));assert.throws(()=>projectCollectionStatus({...i,mode:'live'},raw(data)));assert.throws(()=>projectCollectionStatus(i,JSON.stringify({ResponseCode:'0001',Data:data})));});
test('Paystack projection requires exact integer minor units, reference, currency and explicit success',()=>{const p={...i,provider:'paystack'};const d={status:'success',reference:'tx-1',amount:1234,currency:'GHS'};const body=(data:unknown)=>JSON.stringify({status:true,data});assert.equal(projectCollectionStatus(p,body(d)).providerAmountP,1234);for(const bad of [{...d,amount:1234.01},{...d,reference:'other'},{...d,currency:undefined},{...d,status:'pending'}])assert.throws(()=>projectCollectionStatus(p,body(bad)));});

test('documented currencyCode supported, missing/null/conflicting currency withheld',()=>{
 const d={status:'Paid',transactionId:'tx-1',clientReference:'QA123',amount:12.34,currencyCode:'GHS'};
 const b=(data:unknown)=>JSON.stringify({responseCode:'0000',data});
 assert.equal(projectCollectionStatus(i,b(d)).providerAmountP,1234);
 assert.equal(projectUnboundHubtelCollectionStatus({...i,providerReference:null},b(d)).providerReference,'tx-1');
 for(const bad of [{...d,currencyCode:null},{...d,currencyCode:undefined},{...d,currency:'USD'},{...d,clientReference:undefined},{...d,clientReference:'wrong'},{...d,transactionId:'QA123'},{...d,status:'Unpaid'}])assert.throws(()=>projectUnboundHubtelCollectionStatus({...i,providerReference:null},b(bad)));
});
