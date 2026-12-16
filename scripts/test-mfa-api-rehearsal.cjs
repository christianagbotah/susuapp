// Disposable dedicated fixture only. Never point at an actual institution.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomBytes,randomInt}=require('node:crypto');
const {openSync,closeSync,readFileSync}=require('node:fs');
const {createRequire}=require('node:module');
const {join}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const code='mfa_fixture',database='isusupro_mfa_fixture',role=database+'_app';
const raw=process.env.DATABASE_URL||'';
const u=new URL(raw);
const hosted=process.env.ISUSU_MFA_FIXTURE==='github_hosted_disposable';
if(hosted){assert.equal(process.env.CI,'true');assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');assert.equal(raw,'postgresql://isusupro_mfa_fixture_app:ci-only-mfa-fixture@127.0.0.1:5432/isusupro_mfa_fixture?schema=public');}
else assert.equal(process.env.ISUSU_MFA_FIXTURE,'isolated_disposable');
assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,hosted?'5432':'55432');
assert.equal(u.pathname,'/'+database);assert.equal(u.username,role);
const requireApi=createRequire(join(process.cwd(),'package.json'));
const {PrismaClient}=requireApi('@prisma/client'),bcrypt=requireApi('bcryptjs');
const {totpAtStep}=requireApi('./dist/modules/auth/mfa-credential.js');
const db=new PrismaClient({log:[]});
const key=randomBytes(32).toString('base64url');
const ring=JSON.stringify({active:'fixture_v1',keys:[{id:'fixture_v1',key}]});
const jwt=randomBytes(32).toString('hex'),pin=String(randomInt(100000,1000000)),phone='0240000097';
const host='http://127.0.0.1:21002/api/v1';
const secrets=[key,pin];let child,log;
async function start(enabled,wrong=false){
 log=join(process.env.FIXTURE_TEMP,wrong?'mfa-wrong-key.log':enabled?'mfa-api.log':'mfa-disabled.log');
 const fd=openSync(log,'wx',0o600);
 const env={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',DATABASE_URL:raw,JWT_SECRET:jwt,API_BIND_HOST:'127.0.0.1',PORT:'21002',ISUSU_INSTANCE_CODE:code,ISUSU_DEPLOYMENT_CLASS:'synthetic_preview'};
 if(process.env.PRISMA_QUERY_ENGINE_LIBRARY)env.PRISMA_QUERY_ENGINE_LIBRARY=process.env.PRISMA_QUERY_ENGINE_LIBRARY;
 if(enabled)Object.assign(env,{ISUSU_MFA_MODE:'isolated_rehearsal',ISUSU_MFA_KEYRING:wrong?JSON.stringify({active:'fixture_v1',keys:[{id:'fixture_v1',key:randomBytes(32).toString('base64url')}]}):ring});
 child=spawn(process.execPath,['dist/main.js'],{env,stdio:['ignore',fd,fd]});
 closeSync(fd);
 for(let n=0;n<50;n++){
  if(child.exitCode!==null)throw Error('Fixture API exited before health');
  try{const r=await fetch(host+'/health',{signal:AbortSignal.timeout(1000)});if(r.ok&&(await r.json()).database==='reachable')return;}catch{}
  await delay(400);
 }
 throw Error('Fixture API health not verified');
}
async function stop(){
 if(!child)return;
 if(child.exitCode===null){const c=child;c.kill('SIGTERM');await Promise.race([new Promise(r=>c.once('exit',r)),delay(3000)]);if(c.exitCode===null)c.kill('SIGKILL');}
 if(log){const text=readFileSync(log,'utf8');for(const value of secrets.filter(v=>v.length>6))assert.ok(!text.includes(value),'Private fixture factor leaked in API log');}
 child=null;
}
async function call(path,status,token,body){
 const headers={Accept:'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 if(body!==undefined)headers['Content-Type']='application/json';
 const r=await fetch(host+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 assert.equal(r.status,status,path+' unexpected HTTP status');
 return r.json();
}
function seedOf(s){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';assert.match(s,/^[A-Z2-7]{32}$/);
 let value=0,bits=0;const bytes=[];
 for(const c of s){value=(value<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;bytes.push((value>>bits)&255);}}
 return Buffer.from(bytes);
}
async function main(){
 const rows=await db.$queryRawUnsafe('SELECT current_database() AS db,current_user AS role');
 assert.ok(rows.length===1&&rows[0].db===database&&rows[0].role===role);
 assert.equal(await db.user.count(),0);assert.equal(await db.mfaCredential.count(),0);
 const user=await db.user.create({data:{name:'Synthetic MFA fixture',phone,email:'mfa-fixture@fixture.invalid',role:'admin',memberSince:'2026-12-15',kycLevel:'none',passwordHash:await bcrypt.hash(pin,10)}});
 await start(true);
 const token=(await call('/auth/login',200,null,{phone,pin})).accessToken;
 assert.equal((await call('/auth/mfa/status',200,token)).state,'not_enrolled');
 await call('/auth/mfa/begin',401,token,{pin:pin==='111111'?'222222':'111111'});
 const e=await call('/auth/mfa/begin',200,token,{pin});secrets.push(e.secretBase32);
 const seed=seedOf(e.secretBase32);
 const step=Math.floor(Date.now()/30000);
 const wrong=Array.from({length:100},(_,n)=>String(n).padStart(6,'0')).find(c=>![step-1,step,step+1,step+2].some(t=>totpAtStep(seed,t)===c));
 await call('/auth/mfa/confirm',409,token,{pin,enrollmentId:e.enrollmentId,code:wrong});
 const confirmStep=Math.floor(Date.now()/30000),otp=totpAtStep(seed,confirmStep);
 const result=await call('/auth/mfa/confirm',200,token,{pin,enrollmentId:e.enrollmentId,code:otp});
 assert.ok(result.requiresSignIn===true&&Array.isArray(result.recoveryCodes)&&result.recoveryCodes.length===10);
 secrets.push(...result.recoveryCodes);
 await call('/auth/me',401,token);
 await call('/auth/login',401,null,{phone,pin});
 const recovery=(await call('/auth/login',200,null,{phone,pin,factorKind:'recovery',factorCode:result.recoveryCodes[0]})).accessToken;
 await call('/auth/me',200,recovery);
 assert.equal((await call('/auth/mfa/status',200,recovery)).state,'active');
 await call('/auth/login',401,null,{phone,pin,factorKind:'recovery',factorCode:result.recoveryCodes[0]});
 // Competing requests must not both admit a session with one recovery code.
 const raceBody={phone,pin,factorKind:'recovery',factorCode:result.recoveryCodes[1]};
 const attempts=await Promise.all([1,2].map(()=>fetch(host+'/auth/login',{
   method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},
   body:JSON.stringify(raceBody),signal:AbortSignal.timeout(10000)
 })));
 assert.equal(attempts.filter(r=>r.status===200).length,1,'Exactly one competing recovery request may succeed');
 assert.ok(attempts.every(r=>[200,401,503].includes(r.status)),'Unexpected concurrent admission response');
 const winner=(await attempts.find(r=>r.status===200).json()).accessToken;
 await call('/auth/me',200,winner);
 await call('/auth/login',401,null,raceBody);
 const concurrentState=await db.mfaCredential.findUnique({where:{userId:user.id}});
 assert.equal(JSON.parse(concurrentState.recoveryDigestsJson).length,8);
 console.log('PASS concurrent one-time recovery admission; exactly one winning session');
 const next=Math.max(confirmStep+1,Math.floor(Date.now()/30000)),fresh=totpAtStep(seed,next);
 const second=(await call('/auth/login',200,null,{phone,pin,factorKind:'totp',factorCode:fresh})).accessToken;
 await call('/auth/login',401,null,{phone,pin,factorKind:'totp',factorCode:fresh});
 const row=await db.mfaCredential.findUnique({where:{userId:user.id}});
 assert.ok(row.state==='active'&&row.lastAcceptedStep===next&&JSON.parse(row.recoveryDigestsJson).length===8);
 assert.ok(!row.seedEnvelope.includes(e.secretBase32)&&!row.recoveryDigestsJson.includes(result.recoveryCodes[0]));
 const sessions=await db.authSession.findMany({where:{userId:user.id,revokedAt:null}});
 assert.ok(sessions.length===3&&sessions.every(s=>s.mfaEnrollmentId===e.enrollmentId&&['totp','recovery'].includes(s.mfaMethod)));
 assert.equal(await db.txn.count(),0);
 console.log('PASS actual API enrollment, wrong PIN/code denial, session revocation, PIN-only denial, one-time recovery and TOTP replay prevention');
 await stop();await start(true,true);
 await call('/auth/me',401,second);
 await call('/auth/login',401,null,{phone,pin,factorKind:'recovery',factorCode:result.recoveryCodes[2]});
 const unchanged=await db.mfaCredential.findUnique({where:{userId:user.id}});
 assert.equal(unchanged.revision,row.revision);assert.equal(unchanged.recoveryDigestsJson,row.recoveryDigestsJson);
 console.log('PASS incorrect encryption key denies active sessions and recovery without consuming proof');
 await stop();await start(false);
 await call('/auth/me',401,second);
 await call('/auth/login',503,null,{phone,pin,factorKind:'recovery',factorCode:result.recoveryCodes[2]});
 console.log('PASS missing keyring fails closed for active credential and existing session');
 seed.fill(0);
}
main().catch(e=>{console.error('Synthetic MFA API acceptance failed:',e.message);process.exitCode=1;}).finally(async()=>{try{await stop();}catch{process.exitCode=1;}await db.$disconnect();});
