import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runWorkspaceRehearsalPage} from './workspace-rehearsal-worker.mjs';
const releaseSha='a'.repeat(40),names=['release','database','services','routing','dns','https'];
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(n,overrides={})=>({allocationId:id(n),workspaceId:id(n+100),slug:'sample-'+n,hosting:'managed',releaseSha,webPort:20000+n*2,apiPort:20001+n*2,portCount:2,rehearsalStatus:'rehearsal_pending',verifiedStages:0,activationAllowed:false,...overrides});
function fixture(rows,fail=null){
 const attempts=new Map(),byId=new Map(),calls=[];
 const query=async(sql,args)=>{
  if(sql.startsWith('SELECT a.id'))return {rows};
  if(sql.startsWith('SELECT claim_workspace_rehearsal_step')){
   const [attempt,allocation,stage]=args,key=allocation+':'+stage;
   if(attempts.has(key))return {rows:[{state:attempts.get(key).outcome??'attempt_unresolved'}]};
   const x={attempt,allocation,stage};attempts.set(key,x);byId.set(attempt,x);return {rows:[{state:'claimed'}]};
  }
  if(sql.startsWith('SELECT finish_workspace_rehearsal_step')){const [attempt,outcome]=args;byId.get(attempt).outcome=outcome;return {rows:[{state:outcome}]};}
  throw Error('Unknown query');
 };
 const fixtures=Object.fromEntries(names.map(stage=>[stage,async input=>{
  calls.push([input.allocationId,stage]);assert.ok(Object.isFrozen(input.manifest));
  const evidence={...input,purpose:'synthetic_rehearsal',verified:true,workspaceId:input.manifest.workspaceId,releaseSha:input.manifest.releaseSha};
  if(fail===stage)evidence.workspaceId=id(999);
  return evidence;
 }]));
 return {query,fixtures,calls,attempts};
}
const run=(f,options={})=>runWorkspaceRehearsalPage({...f,releaseSha,purpose:'synthetic_rehearsal',...options});
test('skips blocked and completed allocations, binds evidence to manifest, no duplicate fixtures on replay',async()=>{
 const f=fixture([row(1,{rehearsalStatus:'attempt_unresolved',verifiedStages:2}),row(2),row(3,{rehearsalStatus:'rehearsal_complete',verifiedStages:6})]);
 const r=await run(f);assert.equal(r.state,'page_complete');assert.deepEqual(r.results.map(x=>x.attempted),[false,true,false]);assert.equal(r.activation,'disabled');assert.deepEqual(f.calls,names.map(n=>[id(2),n]));await run(f);assert.equal(f.calls.length,6);
});
test('foreign evidence stops downstream stages and later allocations; replay does not dispatch again',async()=>{
 const f=fixture([row(1),row(2)],'dns');const r=await run(f);assert.equal(r.state,'review_required');assert.equal(r.blockedAllocationId,id(1));assert.equal(r.nextAfter,null);assert.deepEqual(f.calls,names.slice(0,5).map(n=>[id(1),n]));await run(f);assert.equal(f.calls.length,5);
});
test('rejects missing purpose and excessive batch before query',async()=>{let calls=0;const f=fixture([]);f.query=async()=>{calls++;return {rows:[]}};await assert.rejects(run(f,{purpose:'live'}));await assert.rejects(run(f,{limit:21}));assert.equal(calls,0);});
