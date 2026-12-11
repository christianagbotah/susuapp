import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {managedRegistration,registerManagedWorkspace} from '../src/register-managed-workspace.mjs';
const db=new PGlite(),root=new URL('../migrations/',import.meta.url);
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const make=(n,slug,webPort,apiPort)=>({workspaceId:id(n),proposalId:id(n+1),dnsIntentId:id(n+2),allocationId:id(n+3),slug,planId:'starter',branches:3,releaseSha:'a'.repeat(40),webPort,apiPort});
try{
 for(const name of readdirSync(root).filter(n=>n.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(name,root),'utf8'));
 const query=(sql,args)=>db.query(sql,args),a=make(201,'pilot-fixture-one',21101,21102);
 const first=await registerManagedWorkspace(query,a);
 assert.equal(first.state,'planned');assert.equal(first.activation,'disabled');assert.equal(first.hostname,'pilot-fixture-one-isusu.lightworldtech.com');
 assert.deepEqual(await registerManagedWorkspace(query,a),first);
 const counts=async()=> (await db.query("SELECT (SELECT count(*)::int FROM workspace_request) AS requests,(SELECT count(*)::int FROM subscription_proposal) AS proposals,(SELECT count(*)::int FROM workspace_dns_intent) AS intents,(SELECT count(*)::int FROM workspace_allocation) AS allocations,(SELECT count(*)::int FROM workspace_port_reservation) AS ports,(SELECT count(*)::int FROM workspace_rehearsal_overview WHERE activation_allowed) AS active")).rows[0];
 assert.deepEqual(await counts(),{requests:1,proposals:1,intents:1,allocations:1,ports:2,active:0});
 await assert.rejects(registerManagedWorkspace(query,make(301,'pilot-fixture-two',21101,21103)));
 await assert.rejects(registerManagedWorkspace(query,make(401,'pilot-fixture-one',21104,21105)));
 await assert.rejects(registerManagedWorkspace(query,{...a,branches:2}));
 await assert.rejects(registerManagedWorkspace(query,{...a,releaseSha:'b'.repeat(40)}));
 assert.deepEqual(await counts(),{requests:1,proposals:1,intents:1,allocations:1,ports:2,active:0});
 const b=make(501,'pilot-fixture-two',21103,21104);
 assert.equal((await registerManagedWorkspace(query,b)).allocationId,b.allocationId);
 assert.deepEqual(await counts(),{requests:2,proposals:2,intents:2,allocations:2,ports:4,active:0});
 for(const invalid of [{...a,branches:4},{...a,slug:'admin'},{...a,proposalId:a.workspaceId},{...a,webPort:123},{...a,activation:'enabled'},{...a,releaseSha:['a'.repeat(40)]}])assert.throws(()=>managedRegistration(invalid));
 console.log('PASS atomic managed registration, exact replay, occupied port rollback, duplicate slug rollback, conflicting identity denial, independent allocations and disabled activation');
}finally{await db.close();}
