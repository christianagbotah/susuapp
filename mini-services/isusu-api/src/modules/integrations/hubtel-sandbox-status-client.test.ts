import test from 'node:test';
import assert from 'node:assert/strict';
import {queryHubtelSandboxCollectionStatus,queryUnboundHubtelSandboxCollectionStatus} from './hubtel-sandbox-status-client';
const i={provider:'hubtel',clientReference:'QA123',providerReference:'tx-1',totalP:1234,currency:'GHS',direction:'collection',purpose:'wallet_deposit',mode:'sandbox'};
const config={mode:'sandbox' as const,account:'1000000001',apiId:'fixture-id',apiKey:'fixture-key'};
const body=JSON.stringify({ResponseCode:'0000',Data:{Status:'Paid',TransactionId:'tx-1',ClientReference:'QA123',Amount:12.34,Currency:'GHS'}});
const response=(b:string=body,status=200)=>new Response(b,{status,headers:{'content-type':'application/json'}});
test('fixed read-only sandbox query projects exact proof without returning raw response',async()=>{
 let count=0;const mock=(async(url,init)=>{count++;assert.equal(String(url),'https://developers.hubtel.com/sandbox/v1/api-txnstatus/transactions/1000000001/status?clientReference=QA123');assert.equal(init?.method,'GET');assert.equal(init?.redirect,'error');assert.equal(new Headers(init?.headers).get('Authorization'),'Basic '+Buffer.from('fixture-id:fixture-key').toString('base64'));assert.ok(init?.signal);return response();}) as typeof fetch;
 const r=await queryHubtelSandboxCollectionStatus(i,config,mock);assert.equal(count,1);assert.equal(r.providerAmountP,1234);assert.equal(r.providerReference,'tx-1');assert.equal('raw' in r,false);
});
test('rejects production, foreign account path, invalid reference before transport',async()=>{
 let calls=0;const mock=(async()=>{calls++;return response();}) as typeof fetch;
 await assert.rejects(queryHubtelSandboxCollectionStatus({...i,mode:'live'},config,mock));
 await assert.rejects(queryHubtelSandboxCollectionStatus(i,{...config,account:'../../other'},mock));
 await assert.rejects(queryHubtelSandboxCollectionStatus({...i,clientReference:'QA&other=1'},config,mock));assert.equal(calls,0);
});
test('network errors, redirects, non-JSON, oversized bodies and mismatched proof cannot authorize payment',async()=>{
 const failures=[async()=>{throw Error('fixture internal error');},async()=>response(body,503),async()=>new Response(null,{status:302,headers:{Location:'https://other.example.invalid/'}}),async()=>new Response('x'.repeat(32769),{headers:{'content-type':'application/json'}}),async()=>new Response(body,{headers:{'content-type':'text/html'}}),async()=>response(body.replace('tx-1','foreign')),async()=>response(body.replace('12.34','12.35'))];
 for(const failure of failures)await assert.rejects(queryHubtelSandboxCollectionStatus(i,config,failure as typeof fetch));
});

test('ambiguous initiation recovery only queries original reference with explicit mock transport',async()=>{
 const u={...i,providerReference:null};let calls=0;
 const mock=(async(url,init)=>{calls++;assert.ok(String(url).endsWith('clientReference=QA123'));assert.equal(init?.method,'GET');return response();}) as typeof fetch;
 await assert.rejects(queryHubtelSandboxCollectionStatus(u,config,mock));assert.equal(calls,0);
 assert.equal((await queryUnboundHubtelSandboxCollectionStatus(u,config,mock)).providerReference,'tx-1');assert.equal(calls,1);
 await assert.rejects(queryUnboundHubtelSandboxCollectionStatus(u,config,(async()=>response(body.replace('QA123','foreign'))) as typeof fetch));
});
