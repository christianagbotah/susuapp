import {test} from 'node:test';import assert from 'node:assert/strict';import {signIn,signOut,loadAccount,loadSchedule,origin,shouldLockSession,ApiFailure} from './api.ts';
const session={token:'fixture-token',user:{id:'qa',name:'Synthetic QA',role:'customer'}};
const ok=data=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
const fixture={'/wallets':[{id:'w',userId:'qa',type:'main',balance:25.5,currency:'GHS'}],'/transactions?limit=30':[{id:'t',userId:'qa',description:'Synthetic receipt',type:'deposit',amount:5,status:'completed',reference:'QA',date:'2026-11-30',currency:'GHS'}],'/loans':[{id:'l',applicantId:'qa',type:'business',amount:100,status:'active'}],'/susu/groups':[{id:'g',name:'Synthetic group',myRole:'member',contributionAmount:1,contributionFrequency:'daily',currentRound:1,totalRounds:2,status:'active'}]};
test('customer-only sign in and server logout without token persistence',async()=>{let count=0;const fetcher=async(url,init)=>{assert.ok(url.startsWith(origin+'/api/nest/auth/'));count++;return url.endsWith('/login')?ok({accessToken:'fixture-token',tokenType:'Bearer',user:session.user}):ok({revoked:true});};assert.deepEqual(await signIn('0240000000','123456',fetcher),session);assert.equal(await signOut(session.token,fetcher),true);assert.equal(count,2);});
test('read-only own-account retrieval uses fixed origin and authenticated GET',async()=>{const r=await loadAccount(session,async(url,init)=>{assert.equal(init.method,'GET');assert.equal(init.headers.Authorization,'Bearer fixture-token');assert.equal(init.redirect,'error');return ok(fixture[url.slice((origin+'/api/nest').length)]);});assert.equal(r.wallets[0].balance,25.5);assert.equal(r.groups.length,1);});
test('invalid response and cross-account wallet never render as data',async()=>{await assert.rejects(()=>loadAccount(session,async(url)=>ok(url.endsWith('/wallets')?[{...fixture['/wallets'][0],userId:'other'}]:fixture[url.slice((origin+'/api/nest').length)])),/scope/);await assert.rejects(()=>loadAccount(session,async()=>new Response('{}',{status:503})),/unavailable/);await assert.rejects(()=>loadAccount(session,async()=>ok({})),/response/);});
test('legacy schedule unavailable remains explicit; mismatched loan denied',async()=>{assert.deepEqual(await loadSchedule(session,'l',async()=>ok({loanId:'l',status:'unavailable',reason:'LEGACY_QUOTE_NOT_RECONCILED'})),{status:'unavailable',reason:'LEGACY_QUOTE_NOT_RECONCILED'});await assert.rejects(()=>loadSchedule(session,'l',async()=>ok({loanId:'other',status:'unavailable',reason:'NOT_DISBURSED'})),/scope/);});

test('payment-required response locks the session and cannot return account or schedule data',async()=>{
 const expired=async()=>new Response('{}',{status:402});
 const denied=e=>e instanceof ApiFailure&&e.status===402&&shouldLockSession(e)&&/subscription required/i.test(e.message);
 await assert.rejects(()=>signIn('0240000000','123456',expired),denied);
 await assert.rejects(()=>loadAccount(session,expired),denied);
 await assert.rejects(()=>loadSchedule(session,'l',expired),denied);
 for(const status of [401,403])assert.equal(shouldLockSession(new ApiFailure(status,'denied')),true);
 for(const status of [400,500,503])assert.equal(shouldLockSession(new ApiFailure(status,'failure')),false);
});
