// Only the disposable CI APIs; no configurable endpoint or live credentials.
const assert=require('node:assert/strict');
async function run(){
 if(process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true'||process.env.DATABASE_URL!=='postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public')throw Error('Disposable CI only');
 const mode=process.argv[2]??'direct';
 if(!['direct','--packaged-web','--systemd-web'].includes(mode)||process.argv.length>3)throw Error('Unknown fixture mode');
 const packaged=mode!=='direct';
 const a=packaged?'http://127.0.0.1:29461/api/nest':'http://127.0.0.1:4400/api/v1',b=packaged?'http://127.0.0.1:29463/api/nest':'http://127.0.0.1:4401/api/v1';
 if(packaged){
  for(const port of [29461,29463]){
   const denied=await fetch('http://127.0.0.1:'+port+'/api/payments/config',{redirect:'error',signal:AbortSignal.timeout(5000)});
   assert.equal(denied.status,503,'Legacy payment configuration must stay disabled');
  }
  if(mode==='--packaged-web'){
  const missing=await fetch('http://127.0.0.1:29465/api/nest/health',{redirect:'error',signal:AbortSignal.timeout(5000)});
  assert.equal(missing.status,503,'Missing dedicated upstream must fail closed');
  }
 }
 async function request(base,path,status,{token,body}={}){
  const headers={'Content-Type':'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)});
  assert.equal(res.status,status,path+' status');
  return res.json();
 }
 for(const base of [a,b]){assert.equal((await request(base,'/health',200)).database,'reachable');await request(base,'/auth/me',401);await request(base,'/wallets',401);}
 const body={phone:'0240000001',pin:'739251'};
 const first=await request(a,'/auth/login',200,{body}),second=await request(b,'/auth/login',200,{body});
 assert.ok(typeof first.accessToken==='string'&&typeof second.accessToken==='string'&&first.accessToken!==second.accessToken,'Distinct sessions required');
 const tokenA=first.accessToken,tokenB=second.accessToken;
 assert.equal((await request(a,'/auth/me',200,{token:tokenA})).name,'Synthetic Tenant One');
 assert.equal((await request(b,'/auth/me',200,{token:tokenB})).name,'Synthetic Tenant Two');
 assert.equal((await request(a,'/wallets',200,{token:tokenA}))[0].balance,12.34);
 assert.equal((await request(b,'/wallets',200,{token:tokenB}))[0].balance,98.76);
 for(const [base,token] of [[a,tokenB],[b,tokenA]]){
  await request(base,'/auth/me',401,{token});await request(base,'/wallets',401,{token});
  await request(base,'/auth/logout',401,{token,body:{}});
 }
 await request(a,'/auth/logout',200,{token:tokenA,body:{}});
 await request(a,'/auth/me',401,{token:tokenA});
 assert.equal((await request(b,'/auth/me',200,{token:tokenB})).name,'Synthetic Tenant Two');
 assert.equal((await request(b,'/wallets',200,{token:tokenB}))[0].balance,98.76);
 console.log('Tenant identities, balances, foreign-token rejection and local session revocation verified through '+(packaged?'packaged web/API':'direct API'));
}
run().catch(()=>{console.error('Tenant session isolation acceptance failed');process.exitCode=1;});
