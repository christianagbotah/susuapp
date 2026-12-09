import test from 'node:test';import assert from 'node:assert/strict';
import {bindSyntheticPayout,lookupSyntheticPayoutRecipient,initiateSyntheticHubtelPayout,querySyntheticHubtelPayoutStatus,type SandboxPayoutConfig,type SandboxRecipient} from './hubtel-sandbox-payout-client';
import type {PayoutStatusTerms} from './hubtel-payout-status';
const config:SandboxPayoutConfig={mode:'sandbox',collection:{account:'1001',apiId:'collection-fixture',apiKey:'collection-test'},disbursement:{account:'2001',apiId:'payout-fixture',apiKey:'payout-test'},callbackUrl:'https://example.invalid/payout'};
const recipient:SandboxRecipient={applicantId:'customer',recipient:'233240000001',registeredName:'JOHN DOE',channel:'mtn-gh',consentEvidenceId:'fixture-consent'};
const terms:PayoutStatusTerms={mode:'sandbox',provider:'hubtel',purpose:'loan_disbursement',loanId:'loan',reviewId:'review',quoteHash:'a'.repeat(64),approvalId:'approval',appraisalId:'appraisal',destinationEvidenceId:'placeholder',recipient:recipient.recipient,channel:recipient.channel,clientReference:'QA123',providerReference:null,amountP:800,maxFeeP:20,currency:'GHS'};
const response=(x:unknown)=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
const registered={responseCode:'0000',data:{isRegistered:true,name:'John Doe',status:'active',profile:'Subscriber'}};
const accepted={ResponseCode:'0001',Data:{TransactionId:'provider-fixture',ClientReference:'QA123',Amount:8}};
const status={ResponseCode:'success',Data:{TransactionId:'provider-fixture',networkTransactionId:'network-fixture',Amount:8,Fees:0.1,ClientReference:'QA123',Channel:'mtn-gh',CustomerNumber:recipient.recipient,transactionStatus:'success'}};
test('uses collection lookup, disbursement send and independent disbursement status with original reference',async()=>{
 const requests:string[]=[];
 const mock=(async(url,init)=>{requests.push(String(url));const auth=new Headers(init?.headers).get('Authorization');assert.equal(init?.redirect,'error');assert.ok(init?.signal);
 if(requests.length===1){assert.equal(String(url),'https://developers.hubtel.com/sandbox/v1/rnv/v2/merchantaccount/merchants/1001/mobilemoney/verify?channel=mtn-gh&customerMsisdn=233240000001');assert.equal(auth,'Basic '+Buffer.from('collection-fixture:collection-test').toString('base64'));assert.equal(init?.method,'GET');return response(registered);}
 assert.equal(auth,'Basic '+Buffer.from('payout-fixture:payout-test').toString('base64'));
 if(requests.length===2){assert.equal(String(url),'https://developers.hubtel.com/sandbox/v1/smp/api/merchants/2001/send/mobilemoney');assert.equal(init?.method,'POST');const body=JSON.parse(String(init?.body));assert.equal(body.ClientReference,terms.clientReference);assert.equal(body.Amount,8);assert.equal(body.RecipientMsisdn,recipient.recipient);return response(accepted);}
 assert.equal(String(url),'https://developers.hubtel.com/sandbox/v1/smrsc/api/merchants/2001/transactions/status?clientReference=QA123');assert.equal(init?.method,'GET');return response(status);
 }) as typeof fetch;
 const d=await lookupSyntheticPayoutRecipient(recipient,config,mock);assert.equal(d.authorization,'not_authorized');assert.ok(!JSON.stringify(d).includes(recipient.recipient));const t={...terms,destinationEvidenceId:d.destinationEvidenceId};
 const result=await initiateSyntheticHubtelPayout(t,recipient,d,config,bindSyntheticPayout(t,config),mock);assert.deepEqual(result,{outcome:'accepted',providerReference:'provider-fixture',authorization:'not_authorized'});
 const proof=await querySyntheticHubtelPayoutStatus({...t,providerReference:result.providerReference},config,bindSyntheticPayout(t,config),mock);assert.equal(proof.currencyEvidence,'missing');assert.equal(proof.authorization,'not_authorized');assert.equal(requests.length,3);
});
test('foreign name, inactive wallet, shared account, live mode and nonfixture numbers are rejected',async()=>{
 for(const patch of [{name:'OTHER NAME'},{isRegistered:false},{status:'inactive'}])await assert.rejects(lookupSyntheticPayoutRecipient(recipient,config,(async()=>response({...registered,data:{...registered.data,...patch}})) as typeof fetch));
 let called=0;const mock=(async()=>{called++;return response(registered)}) as typeof fetch;
 await assert.rejects(lookupSyntheticPayoutRecipient({...recipient,recipient:'233241234567'},config,mock));
 await assert.rejects(lookupSyntheticPayoutRecipient(recipient,{...config,disbursement:config.collection},mock));
 await assert.rejects(lookupSyntheticPayoutRecipient(recipient,{...config,mode:'live'} as unknown as SandboxPayoutConfig,mock));assert.equal(called,0);
});
test('ambiguous dispatch never retries and can be queried without a provider reference',async()=>{
 const d=await lookupSyntheticPayoutRecipient(recipient,config,(async()=>response(registered)) as typeof fetch),t={...terms,destinationEvidenceId:d.destinationEvidenceId};
 let calls=0;const timeout=(async()=>{calls++;throw Error('timeout')}) as typeof fetch;
 assert.equal((await initiateSyntheticHubtelPayout(t,recipient,d,config,bindSyntheticPayout(t,config),timeout)).outcome,'unknown');assert.equal(calls,1);
 await assert.rejects(initiateSyntheticHubtelPayout(t,{...recipient,applicantId:'other'},d,config,bindSyntheticPayout(t,config),timeout));assert.equal(calls,1);
 const r=await querySyntheticHubtelPayoutStatus(t,config,bindSyntheticPayout(t,config),(async()=>response(status)) as typeof fetch);assert.equal(r.providerReference,'provider-fixture');assert.equal(r.authorization,'not_authorized');
 for(const patch of [{ClientReference:'foreign'},{Amount:8.01},{TransactionId:'QA123'}])assert.equal((await initiateSyntheticHubtelPayout(t,recipient,d,config,bindSyntheticPayout(t,config),(async()=>response({...accepted,Data:{...accepted.Data,...patch}})) as typeof fetch)).outcome,'unknown');
 for(const f of [async()=>new Response('x'.repeat(32769),{headers:{'content-type':'application/json'}}),async()=>new Response(null,{status:302}),async()=>new Response('not json',{headers:{'content-type':'application/json'}})])await assert.rejects(querySyntheticHubtelPayoutStatus(t,config,bindSyntheticPayout(t,config),f as typeof fetch));
});

test('original payout binding is stable across acknowledgement and rejects changed account or reviewed terms before I/O',async()=>{
 const d=await lookupSyntheticPayoutRecipient(recipient,config,(async()=>response(registered)) as typeof fetch);
 const t={...terms,destinationEvidenceId:d.destinationEvidenceId},binding=bindSyntheticPayout(t,config);
 assert.deepEqual(binding,bindSyntheticPayout({...t,providerReference:'provider-fixture'},config));
 assert.ok(!JSON.stringify(binding).includes(recipient.recipient));
 let called=0;const mock=(async()=>{called++;return response(status)}) as typeof fetch;
 for(const c of [{...config,disbursement:{...config.disbursement,account:'2002'}},{...config,collection:{...config.collection,account:'1002'}},{...config,callbackUrl:'https://example.invalid/other'}]){
  await assert.rejects(querySyntheticHubtelPayoutStatus(t,c,binding,mock),/claim binding/);
  await assert.rejects(initiateSyntheticHubtelPayout(t,recipient,d,c,binding,mock),/claim binding/);
 }
 for(const changed of [{...t,amountP:801},{...t,clientReference:'OTHER'},{...t,reviewId:'other'},{...t,maxFeeP:21},{...t,destinationEvidenceId:'foreign'}]){
  await assert.rejects(querySyntheticHubtelPayoutStatus(changed,config,binding,mock),/claim binding/);
 }
 assert.equal(called,0);
 const recovered=await querySyntheticHubtelPayoutStatus({...t,providerReference:'provider-fixture'},config,binding,mock);
 assert.equal(recovered.authorization,'not_authorized');assert.equal(called,1);
});
