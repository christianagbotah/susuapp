'use strict';
// Private in-person enrollment for the commissioned internal pilot only.
// Does not grant financial mutation or commercial activation.
const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const roles=new Set(['customer','agent','treasurer','loan_officer','branch_manager','accountant','teller','field_supervisor','compliance_officer']);
function parse(raw){
 const lines=raw.split('\n');if(lines.length!==7||lines[6]!==''||raw.length>1024)throw Error('Invalid enrollment input');
 const [name,email,phone,role,pin,adminPin]=lines;
 if(name.trim()!==name||name.length<2||name.length>100||/[\x00-\x1f\x7f]/.test(name)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^0[2-5]\d{8}$/.test(phone)||!roles.has(role)||!/^\d{6}$/.test(pin)||/^(\d)\1{5}$/.test(pin)||['123456','654321','012345','543210','112233','121212','123123'].includes(pin))throw Error('Invalid enrollment input');
 if(!/^\d{6}$/.test(adminPin)||adminPin===pin)throw Error('Independent administrator authorization required');
 return {name,email:email.toLowerCase(),phone,role,pin,adminPin};
}
function privateRead(path){
 const fd=fs.openSync(path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{const s=fs.fstatSync(fd);if(!s.isFile()||s.uid!==0||s.nlink!==1||s.mode&0o077||s.size<1||s.size>4096)throw Error('Private credential rejected');const b=Buffer.alloc(s.size+1);if(fs.readSync(fd,b,0,b.length,null)!==s.size)throw Error('Credential changed');return b.subarray(0,s.size).toString('utf8').trim();}finally{fs.closeSync(fd);}
}
async function main(){
 if(process.getuid()!==0||process.argv.length!==2||process.stdin.isTTY)throw Error('Private root enrollment required');
 const member=parse(fs.readFileSync(0,'utf8'));
 const base='/opt/isusupro-instances/lightworld_pilot/releases/';
 const unit='isusupro-lightworld_pilot-api.service';
 assert.equal(cp.execFileSync('/usr/bin/systemctl',['is-active',unit],{encoding:'utf8'}).trim(),'active');
 const api=cp.execFileSync('/usr/bin/systemctl',['show',unit,'-p','WorkingDirectory','--value'],{encoding:'utf8'}).trim();
 if(!api.startsWith(base)||!/^([a-f0-9]{40})\/api$/.test(api.slice(base.length))||fs.realpathSync(api)!==api)throw Error('Installed release identity mismatch');
 const release=api.slice(base.length,base.length+40);
 const proof=JSON.parse(cp.execFileSync('gh',['run','list','-R','christianagbotah/susuapp','--commit',release,'--limit','100','--json','headSha,headBranch,event,name,conclusion'],{encoding:'utf8',maxBuffer:1048576}));
 for(const name of ['Release verification','Commercial security acceptance','Independent native client QA','Independent mobile QA binaries','Independent desktop client QA'])if(!proof.some(r=>r.headSha===release&&r.headBranch==='main'&&r.event==='push'&&r.name===name&&r.conclusion==='success'))throw Error('Release not accepted');
 const credential='/etc/isusupro-instances/lightworld_pilot/credentials/db-url';
 const url=privateRead(credential),u=new URL(url);
 if(u.protocol!=='postgresql:'||u.hostname!=='127.0.0.1'||u.port!=='5432'||u.username!=='isusupro_lightworld_pilot_app'||u.pathname!=='/isusupro_lightworld_pilot'||!u.password||u.search!=='?schema=public'||u.hash)throw Error('Database identity mismatch');
 process.env.PRISMA_QUERY_ENGINE_LIBRARY=api+'/node_modules/.prisma/client/libquery_engine-rhel-openssl-3.0.x.so.node';
 const runtime=createRequire(api+'/package.json'),{PrismaClient}=runtime('@prisma/client'),bcrypt=runtime('bcryptjs');
 const db=new PrismaClient({datasourceUrl:url,log:[]});
 try{
  const hash=await bcrypt.hash(member.pin,12);
  await db.$transaction(async tx=>{
   const proof=await tx.$queryRaw`SELECT current_database()::text AS db, current_user::text AS role, NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS restricted FROM pg_roles WHERE rolname=current_user`;
   assert.deepEqual(proof,[{db:'isusupro_lightworld_pilot',role:'isusupro_lightworld_pilot_app',restricted:true}]);
   const admins=await tx.user.findMany({where:{role:'admin'},take:2,select:{id:true,name:true,branch:true,passwordHash:true}});
   if(admins.length!==1||!admins[0].branch)throw Error('Bootstrap administrator or branch unresolved');
   const actor=admins[0];
   if(!await bcrypt.compare(member.adminPin,actor.passwordHash))throw Error('Administrator approval not authenticated');
   if(await tx.auditLog.count({where:{actorId:actor.id,entityId:actor.id,action:'institution.admin.bootstrap'}})!==1)throw Error('Administrator bootstrap evidence missing');
   // Internal pilot cap, not a substitute for a paid commercial entitlement.
   if(await tx.user.count()>=20)throw Error('Internal pilot account cap reached');
   if(await tx.user.findFirst({where:{OR:[{phone:member.phone},{email:member.email}]},select:{id:true}}))throw Error('Account already exists; no overwrite permitted');
   const user=await tx.user.create({data:{name:member.name,email:member.email,phone:member.phone,role:member.role,branch:actor.branch,memberSince:new Date().toISOString().slice(0,10),kycLevel:'none',passwordHash:hash},select:{id:true}});
   await tx.auditLog.create({data:{actorId:actor.id,actorName:actor.name,actorRole:'admin',action:'institution.member.enroll',entityType:'user',entityId:user.id,detail:JSON.stringify({method:'private_authorized_operator',role:member.role,commercialActivation:false})}});
  },{isolationLevel:'Serializable'});
  console.log('PASS one pilot account enrolled, KYC unverified; no balances, financial records or commercial activation created.');
 }finally{await db.$disconnect();}
}
if(require.main===module)main().catch(()=>{console.error('Enrollment not confirmed; reconcile the private directory before retrying. No credentials disclosed.');process.exitCode=1;});
module.exports={parse};
