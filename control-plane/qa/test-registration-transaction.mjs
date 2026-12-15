import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {registrationTransaction} from '../src/registration-transaction.mjs';
const db=new PGlite(),root=new URL('../migrations/',import.meta.url);
const files=readdirSync(root).filter(n=>n.endsWith('.sql')).sort();
const evidence=files.map((n,i)=>({path:'control-plane/migrations/'+n,sha256:'a'.repeat(64),sourceCommit:i<8?'46d7888b47b9d337968831935f41c7af9eb32f47':i<14?'20c8ccf401f08e5c29edb2d3a7beae40badbb9a3':i===14?'eb8329367c20050dd402bb62ead7449d4798e879':'e4dfffa3963f7b13d55195aa2881ec32c014664d'}));
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const input={workspaceId:id(1),proposalId:id(2),dnsIntentId:id(3),allocationId:id(4),slug:'pilot-operator-fixture',planId:'starter',branches:3,releaseSha:'b'.repeat(40),webPort:21101,apiPort:21102};
try{
 for(const f of files)await db.exec(readFileSync(new URL(f,root),'utf8'));
 await db.exec('CREATE TABLE control_plane_migration_evidence(path text primary key,sha256 text,source_commit text)');
 for(const e of evidence)await db.query('INSERT INTO control_plane_migration_evidence VALUES($1,$2,$3)',[e.path,e.sha256,e.sourceCommit]);
 // Embedded DB does not model the real server name or operator roles. Remove
 // only the exact production identity/role checks for this fixture; SQL body,
 // provenance, allocation constraints and transaction are exercised unchanged.
 const adapt=sql=>sql.replace(/^DO \$\$ BEGIN IF current_database\(\).*?END \$\$;\n/m,'').replace('SET LOCAL ROLE isusu_control_owner;\n','');
 const sql=registrationTransaction(input,evidence);
 assert.match(sql,/current_database\(\)<>'isusu_control_plane'/);assert.match(sql,/SET LOCAL ROLE isusu_control_owner/);
 await db.exec(adapt(sql));await db.exec(adapt(sql));
 const count=async()=> (await db.query('SELECT count(*)::integer AS n FROM workspace_request')).rows[0].n;
 assert.equal(await count(),1);
 const next={...input,workspaceId:id(5),proposalId:id(6),dnsIntentId:id(7),allocationId:id(8),slug:'pilot-operator-other'};
 await assert.rejects(db.exec(adapt(registrationTransaction(next,evidence))));await db.exec('ROLLBACK');assert.equal(await count(),1);
 await db.query('UPDATE control_plane_migration_evidence SET sha256=$1 WHERE path=$2',['c'.repeat(64),evidence[15].path]);
 await assert.rejects(db.exec(adapt(registrationTransaction({...next,webPort:21103,apiPort:21104},evidence))));await db.exec('ROLLBACK');assert.equal(await count(),1);
 assert.throws(()=>registrationTransaction(input,evidence.slice(0,15)));assert.throws(()=>registrationTransaction({...input,slug:"bad';drop"},evidence));
 console.log('PASS operator registration transaction, complete provenance guard, exact replay and conflict rollback');
}finally{await db.close();}
