import test from 'node:test';
import assert from 'node:assert/strict';
import {initiateHubtelSandboxCollection} from './hubtel-sandbox-collection-client';
const intent={provider:'hubtel',mode:'sandbox',purpose:'wallet_deposit',direction:'collection',currency:'GHS',amountP:1234,feeP:0,totalP:1234,clientReference:'QA123',status:'pending',providerReference:null};
const config={mode:'sandbox' as const,account:'1000000001',apiId:'fixture-id',apiKey:'fixture-key',callbackUrl:'https://staging.example.test/callback'};
const payer={name:'Synthetic Member',phone:'233240000001',network:'MTN' as const};
const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
test('one fixed sandbox POST with original reference and exact amount, never terminal success',async()=>{
 let calls=0;const mock=(async(url,init)=>{calls++;assert.equal(String(url),'https://developers.hubtel.com/sandbox/v1/rmp/merchantaccount/merchants/1000000001/receive/mobilemoney');assert.equal(init?.method,'POST');assert.equal(init?.redirect,'error');const b=JSON.parse(String(init?.body));assert.equal(b.ClientReference,'QA123');assert.equal(b.Amount,12.34);assert.equal(b.CustomerMsisdn,payer.phone);assert.equal(b.Channel,'mtn-gh');return response({ResponseCode:'0000',Data:{TransactionId:'fixture-txn',ClientReference:'QA123',Status:'Paid'}});}) as typeof fetch;
 assert.deepEqual(await initiateHubtelSandboxCollection(intent,payer,config,mock),{outcome:'accepted',providerReference:'fixture-txn',reason:'accepted_for_processing'});assert.equal(calls,1);
});
test('reject live, real payer, unsupported amount or callback before any request',async()=>{
 let calls=0;const mock=(async()=>{calls++;return response({});}) as typeof fetch;
 await assert.rejects(initiateHubtelSandboxCollection({...intent,mode:'live'},payer,config,mock));
 await assert.rejects(initiateHubtelSandboxCollection(intent,{...payer,phone:'233240000099'},config,mock));
 await assert.rejects(initiateHubtelSandboxCollection({...intent,totalP:1235},payer,config,mock));
 await assert.rejects(initiateHubtelSandboxCollection(intent,payer,{...config,callbackUrl:'http://example.test/callback'},mock));assert.equal(calls,0);
});
test('inconclusive responses retain the same request and do not retry',async()=>{
 for(const result of [()=>{throw Error('timeout');},()=>response({},503),()=>response({ResponseCode:'0001',Data:{TransactionId:'fixture-txn',ClientReference:'OTHER'}}),()=>response({ResponseCode:'0000',Data:{}}),()=>response({ResponseCode:'0001',Data:{TransactionId:'QA123'}}),()=>response({ResponseCode:'0001',Data:{TransactionId:'fixture-txn',transactionId:'other'}})]){
  let calls=0;const mock=(async()=>{calls++;return result();}) as typeof fetch;
  assert.deepEqual(await initiateHubtelSandboxCollection(intent,payer,config,mock),{outcome:'unknown',providerReference:null,reason:'provider_outcome_unconfirmed'});assert.equal(calls,1);
 }
});
