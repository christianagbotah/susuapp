import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceQueuePage} from './workspace-queue.mjs';
const releaseSha='a'.repeat(40);
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(n,overrides={})=>({allocationId:id(n),workspaceId:id(n+100),slug:'sample-'+n,hosting:'managed',releaseSha,webPort:20000+n*2,apiPort:20001+n*2,portCount:2,rehearsalStatus:'rehearsal_pending',verifiedStages:0,activationAllowed:false,...overrides});
const page=(rows,options={})=>workspaceQueuePage(async()=>({rows}),{releaseSha,...options});
test('bounded exact-release keyset discovery includes blocked work and never activates',async()=>{
 let args;const first=await workspaceQueuePage(async(sql,a)=>{assert.match(sql,/a\.release_sha=\$1/);assert.match(sql,/a\.id>\$2::uuid/);assert.match(sql,/LIMIT \$3/);args=a;return {rows:[row(1),row(2,{rehearsalStatus:'attempt_unresolved',verifiedStages:3}),row(3)]};},{releaseSha,limit:2});
 assert.deepEqual(args,[releaseSha,null,3]);assert.equal(first.nextAfter,id(2));assert.equal(first.scanned,2);assert.equal(first.rows[0].eligibleForSyntheticRehearsal,true);assert.equal(first.rows[1].eligibleForSyntheticRehearsal,false);assert.equal(first.authority,'discovery_only');assert.equal(first.activation,'disabled');
 const next=await page([row(3,{rehearsalStatus:'rehearsal_complete',verifiedStages:6})],{after:first.nextAfter,limit:2});assert.equal(next.nextAfter,null);assert.equal(next.rows[0].eligibleForSyntheticRehearsal,false);assert.equal(next.rows[0].hostname,'sample-3-isusu.lightworldtech.com');
});
test('empty page and invalid requests',async()=>{assert.equal((await page([])).scanned,0);for(const options of [{limit:0},{limit:101},{after:'bad'},{releaseSha:'invalid'}])await assert.rejects(page([],options));});
test('invalid database projections fail closed, even on lookahead row',async()=>{
 for(const bad of [row(2,{releaseSha:'b'.repeat(40)}),row(2,{activationAllowed:true}),row(2,{portCount:1}),row(2,{webPort:4000}),row(2,{hosting:'client'}),row(2,{verifiedStages:6}),row(2,{rehearsalStatus:'rehearsal_complete'}),row(2,{rehearsalStatus:'unknown'}),row(2,{workspaceId:id(101)}),row(1)])await assert.rejects(page([row(1),bad],{limit:1}));
 await assert.rejects(page([row(1)],{after:id(1)}));await assert.rejects(page([row(1),row(2),row(3)],{limit:1}));
});

test('duplicate hostname or port in lookahead blocks the entire page',async()=>{
 for(const patch of [{slug:'sample-1'},{apiPort:20002},{webPort:20003}])await assert.rejects(page([row(1),row(2,patch)],{limit:1}),/allocation conflict/);
});
