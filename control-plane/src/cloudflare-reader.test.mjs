import {test} from 'node:test';import assert from 'node:assert/strict';import {cloudflareReader} from './cloudflare-reader.mjs';
const zoneId='a'.repeat(32),token='fixture_token_not_a_real_secret_123',name='sunrise-isusu.lightworldtech.com',workspaceId='00000000-0000-4000-8000-000000000001';
const zone={success:true,errors:[],result:{id:zoneId,name:'lightworldtech.com',status:'active',type:'full'}};
const page=(rows=[],n=1,total=1,count=rows.length)=>({success:true,errors:[],result:rows,result_info:{page:n,count:rows.length,total_pages:total,total_count:count}});
function fixture(responses){const calls=[];const reader=cloudflareReader({token,zoneId,transport:async(url,opts)=>{calls.push({url,opts});assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(url.origin,'https://api.cloudflare.com');return {ok:true,json:async()=>responses.shift()};}});return {reader,calls};}
test('zone and exact-name lookup is read only and never returns credentials or provider records',async()=>{const {reader,calls}=fixture([zone,page()]);const r=await reader.inspectWorkspace({slug:'sunrise',workspaceId});assert.equal(r.decision,'create_proposal');assert.equal(r.activation,'disabled');assert.equal(r.writePermission,'not_verified');assert.equal(calls.length,2);assert.equal(calls[1].url.searchParams.get('name.exact'),name);assert.ok(!JSON.stringify(r).includes(token));});
test('wrong zone and malformed pagination fail closed',async()=>{for(const responses of [[{...zone,result:{...zone.result,name:'other.example'}}],[zone,{...page(),result_info:undefined}],[zone,page([{name:'other.example',id:'x'}])],[zone,page([],1,1,1)]]){const {reader}=fixture(responses);await assert.rejects(reader.inspectWorkspace({slug:'sunrise',workspaceId}),/Cloudflare read verification failed/);}});
test('all pages are inspected and an unrelated record requires review',async()=>{const {reader,calls}=fixture([zone,page([{name,id:'a',type:'TXT'}],1,2,2),page([{name,id:'b',type:'A'}],2,2,2)]);assert.equal((await reader.inspectWorkspace({slug:'sunrise',workspaceId})).decision,'review');assert.equal(calls.length,3);});
test('provider failure does not reveal error contents or retry',async()=>{let count=0;const reader=cloudflareReader({token,zoneId,transport:async()=>{count++;throw new Error(token);}});await assert.rejects(reader.verifyZone(),e=>e.message==='Cloudflare read verification failed');assert.equal(count,1);});

const attemptId='00000000-0000-4000-8000-000000000002';
const owned={id:'owned-fixture',name,type:'CNAME',content:'isusu-origin.lightworldtech.com',proxied:true,ttl:1,comment:`isusupro-workspace:${workspaceId}`};
const claim=async({name,workspaceId,record,existingRecordId,termsSha})=>({decision:'claimed',workspaceId,hostname:name,origin:'isusu-origin.lightworldtech.com',operation:record?'create':'reconcile',existingRecordId,termsSha,attemptId});
function writeFixture(responses){const calls=[];const reader=cloudflareReader({token,zoneId,transport:async(url,opts)=>{calls.push({url,opts});assert.equal(url.origin,'https://api.cloudflare.com');assert.equal(opts.redirect,'error');const next=responses.shift();if(next instanceof Error)throw next;return {ok:true,json:async()=>next};}});return {reader,calls};}
test('create requires durable claim; mismatched or denied claim never sends POST',async()=>{for(const claimAttempt of [undefined,async()=>({decision:'denied'}),async args=>({...await claim(args),hostname:'wrong.lightworldtech.com'})]){const {reader,calls}=writeFixture([zone,page()]);if(!claimAttempt)await assert.rejects(reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt}));else assert.equal((await reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt})).state,'review');assert.equal(calls.filter(c=>c.opts.method==='POST').length,0);}});
test('single canonical create followed by independent exact inventory verification',async()=>{const {reader,calls}=writeFixture([zone,page(),page(),{},page([owned])]);const r=await reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt:claim,reserveDispatch:async proof=>{assert.equal(proof.attemptId,attemptId);assert.match(proof.termsSha,/^[a-f0-9]{64}$/);assert.ok(calls.every(c=>c.opts.method==='GET'));return true;}});assert.equal(r.state,'verified_record');assert.equal(r.recordId,owned.id);assert.equal(r.activation,'disabled');const writes=calls.filter(c=>c.opts.method==='POST');assert.equal(writes.length,1);assert.deepEqual(JSON.parse(writes[0].opts.body),{type:owned.type,name,content:owned.content,proxied:true,ttl:1,comment:owned.comment});});
test('ambiguous create is reconciled once and never blindly retried',async()=>{for(const rows of [[owned],[]]){const {reader,calls}=writeFixture([zone,page(),page(),new Error(token),page(rows)]);const r=await reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt:claim,reserveDispatch:async()=>true});assert.equal(r.state,rows.length?'verified_record':'review');assert.equal(calls.filter(c=>c.opts.method==='POST').length,1);assert.ok(!JSON.stringify(r).includes(token));}});
test('owned replay and intervening conflict never create another record',async()=>{for(const [responses,expected] of [[[zone,page([owned]),page([owned])],'verified_record'],[[zone,page(),page([{...owned,comment:'other owner'}])],'review']]){const {reader,calls}=writeFixture(responses);const r=await reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt:claim});assert.equal(r.state,expected);assert.equal(calls.filter(c=>c.opts.method==='POST').length,0);}});

test('active token alone cannot authorize DNS or activation',async()=>{const active={success:true,errors:[],result:{status:'active'}};const {reader,calls}=fixture([active,{success:false,errors:[{code:9109}],result:null}]);const r=await reader.diagnose();assert.deepEqual(r,{tokenStatus:'active',zoneStatus:'not_verified',writePermission:'not_verified',activation:'disabled'});assert.equal(calls.length,2);assert.ok(calls.every(c=>c.opts.method==='GET'));});
test('zone read verification does not depend on user-token endpoint support',async()=>{const {reader}=fixture([{success:false,errors:[{code:1000}],result:null},zone]);assert.deepEqual(await reader.diagnose(),{tokenStatus:'unverified',zoneStatus:'verified_read_access',writePermission:'not_verified',activation:'disabled'});});

test('fixed project endpoint inventory only queries authorized exact names and reports status',async()=>{const names=['isusupro.lightworldtech.com','isusu-demo.lightworldtech.com','dist.lightworldtech.com','isusu-origin.lightworldtech.com'];const {reader,calls}=fixture([zone,...names.map((name,i)=>page(i===3?[]:[{name,id:'fixture-'+i,type:'A',proxied:true,content:'192.0.2.1'}]))]);const result=await reader.inspectProjectEndpoints();assert.deepEqual(result.map(x=>x.name),names);assert.equal(result[3].recordStatus,'no_address_record');assert.ok(!JSON.stringify(result).includes('192.0.2.1'));assert.deepEqual(calls.slice(1).map(c=>c.url.searchParams.get('name.exact')),names);assert.ok(calls.every(c=>c.opts.method==='GET'));});

test('claim binds operation and exact record identity; changed inventory is not adopted',async()=>{
 for(const [responses,reason] of [
  [[zone,page([owned]),page([{...owned,id:'different-fixture'}])],'CLAIM_INVENTORY_CHANGED'],
  [[zone,page([owned]),page()],'CLAIM_INVENTORY_CHANGED'],
  [[zone,page(),page([owned])],'CLAIM_INVENTORY_CHANGED'],
  [[zone,page([owned]),new Error('lookup failed')],'POST_CLAIM_LOOKUP_UNVERIFIED']
 ]){
  const {reader,calls}=writeFixture(responses);const r=await reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt:claim});
  assert.equal(r.state,'review');assert.equal(r.reason,reason);assert.equal(r.recordId,null);assert.ok(calls.every(c=>c.opts.method==='GET'));
 }
 for(const patch of [{termsSha:'0'.repeat(64)},{existingRecordId:'other-fixture'},{operation:'create'}]){
  const {reader,calls}=writeFixture([zone,page([owned])]);
  const r=await reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt:async args=>({...await claim(args),...patch})});
  assert.equal(r.reason,'CLAIM_NOT_VERIFIED');assert.equal(calls.length,2);
 }
});

test('missing, denied or ambiguous dispatch reservation never sends a create request',async()=>{
 for(const reserveDispatch of [undefined,null,async()=>false,async()=>({state:'dispatch_reserved'}),async()=>{throw Error('uncertain reservation')}]) {
  const {reader,calls}=writeFixture([zone,page(),page()]);
  const r=await reader.createAfterClaim({slug:'sunrise',workspaceId,claimAttempt:claim,reserveDispatch});
  assert.equal(r.state,'review');assert.equal(r.reason,'DISPATCH_NOT_RESERVED');assert.equal(r.recordId,null);
  assert.ok(calls.every(c=>c.opts.method==='GET'));
 }
});
