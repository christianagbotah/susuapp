'use strict';
// Operator-only first administrator for the exact installed internal pilot.
// All sensitive input stays on stdin/in process memory, never in command args,
// logs, shell history, evidence files, or public responses.
const fs=require('node:fs'),https=require('node:https'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const release='61b883007777b4d410eb0c1020b43cb3d16b174f',workspace='82e12aaa-77c5-4d07-9ee9-0885ad418b90';
const api='/opt/isusupro-instances/lightworld_pilot/releases/'+release+'/api';
const pilot='/opt/isusupro-staging/first-pilot-plan-n6DNt1';
const credentials='/etc/isusupro-instances/lightworld_pilot/credentials/db-url';
const host='lightworld-pilot-isusu.lightworldtech.com',origin='163.245.212.15';
function privateRead(path,max=4096){
 const fd=fs.openSync(path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{const s=fs.fstatSync(fd);if(!s.isFile()||s.uid!==0||s.nlink!==1||s.mode&0o077||s.size<1||s.size>max)throw Error('Private input rejected');const b=Buffer.alloc(s.size+1),n=fs.readSync(fd,b,0,b.length,null);if(n!==s.size)throw Error('Private input changed');return b.subarray(0,n).toString('utf8');}finally{fs.closeSync(fd);}
}
function input(raw){
 const lines=raw.split('\n');if(lines.length!==5||lines[4]!==''||raw.length>1024)throw Error('Invalid input');
 const [name,email,phone,pin]=lines;
 if(name.trim()!==name||name.length<2||name.length>100||/[\x00-\x1f\x7f]/.test(name)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^0[2-5][0-9]{8}$/.test(phone)||!/^\d{6}$/.test(pin)||/^(\d)\1{5}$/.test(pin)||['123456','654321','012345','543210','112233','121212','123123','000000'].includes(pin))throw Error('Invalid administrator enrollment input');
 return {name,email:email.toLowerCase(),phone,pin};
}
function request(path,expected,{token,body}={}){
 return new Promise((resolve,reject)=>{
  const data=body===undefined?null:JSON.stringify(body),headers={Accept:'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  if(data!==null){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(data);}
  // Direct origin TLS with exact SNI/hostname and normal public CA verification.
  // No insecure mode or ambient proxy; never send credentials to another tenant.
  const req=https.request({hostname:host,servername:host,port:443,path:'/api/nest'+path,method:data===null?'GET':'POST',headers,lookup:(_name,options,cb)=>options.all?cb(null,[{address:origin,family:4}]):cb(null,origin,4),timeout:8000,rejectUnauthorized:true},res=>{
   let size=0,chunks=[];res.on('data',b=>{size+=b.length;if(size>65536){res.destroy();reject(Error('Oversized response'));}else chunks.push(b);});res.on('error',reject);res.on('end',()=>{try{assert.equal(res.statusCode,expected);resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(Error('Unexpected acceptance response'));}});
  });req.on('timeout',()=>req.destroy(Error('Timed out')));req.on('error',reject);req.end(data??undefined);
 });
}
async function main(){
 if(process.getuid()!==0||process.argv.length!==2||process.stdin.isTTY)throw Error('Private root operator input required');
 const {name,email,phone,pin}=input(fs.readFileSync(0,'utf8'));
 const allocation=JSON.parse(privateRead(pilot+'/allocation.json'));
 if(allocation.workspaceId!==workspace||allocation.slug!=='lightworld-pilot'||allocation.releaseSha!==release||allocation.apiPort!==21982||allocation.webPort!==21981)throw Error('Pilot allocation mismatch');
 const install=JSON.parse(privateRead(pilot+'/runtime-install-CCYOkm/RUNTIME-INSTALLED.json'));
 const publicProof=JSON.parse(privateRead(pilot+'/public-commission-N0X2VI/PUBLIC-PILOT.json'));
 if(install.workspaceId!==workspace||install.releaseSha!==release||install.loopbackHealth!=='verified'||install.activation!=='disabled'||publicProof.hostname!==host||publicProof.origin_tls!=='verified'||publicProof.financial_mutation!=='blocked'||publicProof.commercial_activation!=='disabled')throw Error('Commissioning evidence mismatch');
 assert.equal((await request('/health',200)).database,'reachable');
 await request('/auth/me',401);
 const url=privateRead(credentials).trim(),u=new URL(url);
 if(u.protocol!=='postgresql:'||u.hostname!=='127.0.0.1'||u.port!=='5432'||u.username!=='isusupro_lightworld_pilot_app'||u.pathname!=='/isusupro_lightworld_pilot'||!u.password||u.search!=='?schema=public'||u.hash)throw Error('Database identity mismatch');
 process.env.PRISMA_QUERY_ENGINE_LIBRARY=api+'/node_modules/.prisma/client/libquery_engine-rhel-openssl-3.0.x.so.node';
 const requireRuntime=createRequire(api+'/package.json'),{PrismaClient}=requireRuntime('@prisma/client'),bcrypt=requireRuntime('bcryptjs');
 const db=new PrismaClient({datasourceUrl:url,log:[]});
 let userId,created=false,token;
 try{
  const hash=await bcrypt.hash(pin,12);
  const row=await db.$transaction(async tx=>{
   const proof=await tx.$queryRaw`SELECT current_database()::text AS db, current_user::text AS role, NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS restricted FROM pg_roles WHERE rolname=current_user`;
   assert.deepEqual(proof,[{db:'isusupro_lightworld_pilot',role:'isusupro_lightworld_pilot_app',restricted:true}]);
   const users=await tx.user.findMany({take:2,select:{id:true,name:true,email:true,phone:true,role:true,passwordHash:true}});
   if(await tx.wallet.count()||await tx.loan.count()||await tx.txn.count())throw Error('Pilot is not an empty financial fixture');
   if(users.length){
    const user=users[0];if(users.length!==1||user.name!==name||user.email!==email||user.phone!==phone||user.role!=='admin'||!await bcrypt.compare(pin,user.passwordHash)||await tx.auditLog.count({where:{actorId:user.id,entityId:user.id,action:'institution.admin.bootstrap'}})!==1)throw Error('Existing user; refuse overwrite');
    return {id:user.id,created:false};
   }
   if(await tx.authSession.count()||await tx.auditLog.count())throw Error('Unexpected existing identity evidence');
   const user=await tx.user.create({data:{name,email,phone,role:'admin',kycLevel:'none',memberSince:new Date().toISOString().slice(0,10),branch:'Lightworld Pilot',passwordHash:hash},select:{id:true}});
   await tx.auditLog.create({data:{actorId:user.id,actorName:name,actorRole:'admin',action:'institution.admin.bootstrap',entityType:'user',entityId:user.id,detail:JSON.stringify({method:'private_authorized_operator',workspace,commercialActivation:false})}});
   return {id:user.id,created:true};
  },{isolationLevel:'Serializable'});
  userId=row.id;created=row.created;
  const login=await request('/auth/login',200,{body:{phone,pin}});token=login.accessToken;assert.ok(typeof token==='string'&&token.length>30&&token.length<8192);
  assert.equal(login.user.id,userId);assert.equal(login.user.role,'admin');
  const me=await request('/auth/me',200,{token});assert.equal(me.id,userId);assert.equal(me.role,'admin');
  const sessions=await request('/auth/sessions',200,{token});assert.ok(sessions.sessions.some(s=>s.current===true));
  const preferences=await request('/auth/admin-preferences',200,{token});assert.equal(preferences.owner,userId);
  assert.equal((await request('/auth/logout',200,{token,body:{}})).revoked,true);
  await request('/auth/me',401,{token});token=undefined;
  assert.equal(await db.user.count(),1);assert.equal(await db.wallet.count(),0);assert.equal(await db.loan.count(),0);assert.equal(await db.txn.count(),0);
  const evidence=fs.mkdtempSync(pilot+'/admin-acceptance-');fs.chmodSync(evidence,0o700);
  fs.writeFileSync(evidence+'/ADMIN-ACCEPTED.json',JSON.stringify({workspace,release,administratorId:userId,created,authenticatedOriginTls:true,profile:true,session:true,preferences:true,logout:true,emptyFinancialRecords:true,commercialActivation:false},null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log('PASS administrator enrolled and authenticated; profile, active session, admin preferences, logout and revoked-token denial verified over trusted origin HTTPS. No financial records created. Evidence: '+evidence);
 }finally{if(token)try{await request('/auth/logout',200,{token,body:{}});}catch{}await db.$disconnect();}
}
if(require.main===module)main().catch(()=>{console.error('Enrollment or acceptance failed. No credentials disclosed; an already-created administrator is retained. Re-run only with identical private identity/PIN or reconcile privately.');process.exitCode=1;});
module.exports={input};
