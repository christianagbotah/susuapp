// Only the disposable CI APIs; no configurable endpoint or live credentials.
const assert=require('node:assert/strict');
async function run(){
 if(process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true'||process.env.DATABASE_URL!=='postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public')throw Error('Disposable CI only');
 const a='http://127.0.0.1:4400/api/v1',b='http://127.0.0.1:4401/api/v1';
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
 console.log('Tenant identities, balances, foreign-token rejection and local session revocation verified');
}
run().catch(()=>{console.error('Tenant session isolation acceptance failed');process.exitCode=1;});
