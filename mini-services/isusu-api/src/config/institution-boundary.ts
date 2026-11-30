/** Single database per instance. This validates deployment isolation, not commercial authorization. */
export type Boundary={kind:'development'|'sqlite_preview'}|{kind:'postgres_preview';database:string;role:string};
const deny=()=>{throw new Error('Institution database boundary not verified');};
export function deploymentBoundary(env:NodeJS.ProcessEnv):Boundary{
 if(env.NODE_ENV!=='production')return {kind:'development'};
 if((env.API_BIND_HOST??'127.0.0.1')!=='127.0.0.1')return deny() as never;
 if(env.DATABASE_URL==='file:/var/lib/isusupro-preview/preview.db'&&(!env.ISUSU_DEPLOYMENT_CLASS||env.ISUSU_DEPLOYMENT_CLASS==='synthetic_preview'))return {kind:'sqlite_preview'};
 const code=env.ISUSU_INSTANCE_CODE??'';
 if(env.ISUSU_DEPLOYMENT_CLASS!=='synthetic_preview'||!/^[a-z][a-z0-9_]{2,22}$/.test(code))return deny() as never;
 const database='isusupro_'+code,role=database+'_app';
 try{const url=new URL(env.DATABASE_URL??'');if(!['postgresql:','postgres:'].includes(url.protocol)||url.hostname!=='127.0.0.1'||!url.port||url.pathname!=='/'+database||decodeURIComponent(url.username)!==role||!url.password||url.hash||url.searchParams.get('schema')!=='public'||[...url.searchParams.keys()].some(k=>k!=='schema')||url.searchParams.getAll('schema').length!==1)return deny() as never;}catch{return deny() as never;}
 return {kind:'postgres_preview',database,role};
}
export type RoleProof={database:string;role:string;superuser:boolean;createRole:boolean;createDb:boolean;replication:boolean;bypassRls:boolean;otherInstanceConnect:boolean;roleMembership:boolean;databaseCreate:boolean;schemaCreate:boolean;ownsRelations:boolean};
export function verifyPostgresBoundary(boundary:Extract<Boundary,{kind:'postgres_preview'}>,rows:RoleProof[]){
 const r=rows[0];if(rows.length!==1||!r||r.database!==boundary.database||r.role!==boundary.role||r.superuser!==false||r.createRole!==false||r.createDb!==false||r.replication!==false||r.bypassRls!==false||r.otherInstanceConnect!==false||r.roleMembership!==false||r.databaseCreate!==false||r.schemaCreate!==false||r.ownsRelations!==false)deny();
}

export type SchemaTableProof={name:string;canRead:boolean;canInsert:boolean;canUpdate:boolean;canDelete:boolean};
export function verifySchemaBoundary(expected:string[],rows:SchemaTableProof[]){
 const names=new Set(expected),actual=new Set(rows.map(r=>r.name));
 if(!names.size||names.size!==expected.length||actual.size!==rows.length||!actual.has('_prisma_migrations')||actual.size!==names.size+1||expected.some(n=>!actual.has(n)))deny();
 for(const row of rows){const permitted=row.name!=='_prisma_migrations';if(row.canRead!==permitted||row.canInsert!==permitted||row.canUpdate!==permitted||row.canDelete!==permitted)deny();}
}
