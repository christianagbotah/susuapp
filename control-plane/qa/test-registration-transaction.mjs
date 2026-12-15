import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {registrationTransaction} from '../src/registration-transaction.mjs';
const db=new PGlite(),root=new URL('../migrations/',import.meta.url);
const files=readdirSync(root).filter(n=>n.endsWith('.sql')).sort();
const evidence=files.map((n,i)=>({path:'control-plane/migrations/'+n,sha256:createHash('sha256').update(readFileSync(new URL(n,root))).digest('hex'),sourceCommit:i<8?'46d7888b47b9d337968831935f41c7af9eb32f47':i<14?'20c8ccf401f08e5c29edb2d3a7beae40badbb9a3':i===14?'eb8329367c20050dd402bb62ead7449d4798e879':'e4dfffa3963f7b13d55195aa2881ec32c014664d'}));
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const input={workspaceId:id(1),proposalId:id(2),dnsIntentId:id(3),allocationId:id(4),slug:'pilot-operator-fixture',planId:'starter',branches:3,releaseSha:'b'.repeat(40),webPort:21101,apiPort:21102};
try{
 assert.equal(files.length,16);
 for(const f of files.slice(0,15))await db.exec(readFileSync(new URL(f,root),'utf8'));
 // A legacy conflicting row must prevent migration; never silently delete or rename it.
 await db.exec('BEGIN');
 await db.query("INSERT INTO workspace_request(id,slug,plan_id,catalog_version,requested_branches,hosting) VALUES($1,'origin','free','proposal-2026-11-30-v1',1,'managed')",[id(90)]);
 await assert.rejects(db.exec(readFileSync(new URL(files[15],root),'utf8')));
 await db.exec('ROLLBACK');
 assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_constraint WHERE conname='workspace_request_infrastructure_slug_reserved'")).rows[0].n,0);
 // The new migration is valid inside the caller's transaction; rollback also removes its DDL.
 await db.exec('BEGIN');
 await db.exec(readFileSync(new URL(files[15],root),'utf8'));
 await db.exec('ROLLBACK');
 assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_constraint WHERE conname='workspace_request_infrastructure_slug_reserved'")).rows[0].n,0);
 await db.exec(readFileSync(new URL(files[15],root),'utf8'));
 assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_constraint WHERE conname='workspace_request_infrastructure_slug_reserved'")).rows[0].n,1);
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
