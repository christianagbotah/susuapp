import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));const db=new PGlite();
const shell=readFileSync(root+'/scripts/test-control-plane-ci.sh','utf8');
const blocks=[...shell.matchAll(/^psql_control <<'SQL'\n([\s\S]*?)^SQL$/gm)].map(m=>m[1]);
const migrations=readdirSync(root+'/control-plane/migrations').filter(s=>s.endsWith('.sql')).sort();
if(blocks.length!==migrations.length)throw Error('Mismatch between migration and assertion blocks');
try{for(let i=0;i<migrations.length;i++){const file=migrations[i];console.log('Apply',file);await db.exec(readFileSync(root+'/control-plane/migrations/'+file,'utf8'));await db.exec(blocks[i]);console.log('PASS',file);if(i===1)await db.exec("SELECT record_workspace_proposal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000011','race-replay','starter',3,'managed')");}console.log('All embedded PostgreSQL migration assertions passed; real cluster concurrency and privilege tests not included.');}finally{await db.close();}
