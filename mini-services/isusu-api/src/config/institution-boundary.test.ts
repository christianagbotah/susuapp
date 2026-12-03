import {test} from 'node:test';import assert from 'node:assert/strict';import {deploymentBoundary,verifyPostgresBoundary,verifySchemaBoundary} from './institution-boundary';
const env={NODE_ENV:'production',ISUSU_INSTANCE_CODE:'qa_one',ISUSU_DEPLOYMENT_CLASS:'synthetic_preview',DATABASE_URL:'postgresql://isusupro_qa_one_app:fixture@127.0.0.1:5432/isusupro_qa_one?schema=public'};
test('only known SQLite preview or explicitly dedicated local PostgreSQL allowed in deployed runtime',()=>{assert.equal(deploymentBoundary({NODE_ENV:'production',DATABASE_URL:'file:/var/lib/isusupro-preview/preview.db'}).kind,'sqlite_preview');assert.deepEqual(deploymentBoundary(env),{kind:'postgres_preview',database:'isusupro_qa_one',role:'isusupro_qa_one_app'});for(const patch of [{DATABASE_URL:'file:/tmp/other.db'},{ISUSU_DEPLOYMENT_CLASS:'commercial'},{ISUSU_INSTANCE_CODE:'qa_two'},{API_BIND_HOST:'0.0.0.0'},{DATABASE_URL:env.DATABASE_URL.replace('127.0.0.1','db.example.invalid')},{DATABASE_URL:env.DATABASE_URL+'&options=foo'}])assert.throws(()=>deploymentBoundary({...env,...patch}),/boundary not verified/);});
test('actual database identity and least-privilege role proof must match; cross-instance connect rejected',()=>{const b={kind:'postgres_preview',database:'isusupro_qa_one',role:'isusupro_qa_one_app'} as const;const row={database:b.database,role:b.role,superuser:false,createRole:false,createDb:false,replication:false,bypassRls:false,otherInstanceConnect:false,roleMembership:false,databaseCreate:false,schemaCreate:false,ownsRelations:false};assert.doesNotThrow(()=>verifyPostgresBoundary(b,[row]));for(const patch of [{database:'isusupro_qa_two'},{role:'postgres'},{superuser:true},{createRole:true},{createDb:true},{replication:true},{bypassRls:true},{otherInstanceConnect:true},{roleMembership:true},{databaseCreate:true},{schemaCreate:true},{ownsRelations:true}])assert.throws(()=>verifyPostgresBoundary(b,[{...row,...patch}]));assert.throws(()=>verifyPostgresBoundary(b,[]));});

test('schema proof requires exact migrated domain tables, runtime DML and no migration metadata access',()=>{const yes={canRead:true,canInsert:true,canUpdate:true,canDelete:true},no={canRead:false,canInsert:false,canUpdate:false,canDelete:false};const rows=[{name:'User',...yes},{name:'Wallet',...yes},{name:'_prisma_migrations',...no}];assert.doesNotThrow(()=>verifySchemaBoundary(['User','Wallet'],rows));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],rows.slice(1)));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],[...rows,{name:'Unexpected',...yes}]));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],rows.map(r=>r.name==='Wallet'?{...r,canUpdate:false}:r)));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],rows.map(r=>r.name==='_prisma_migrations'?{...r,canRead:true}:r)));});

import {subscriptionRehearsalConfig,evaluateSubscriptionRow} from './subscription-rehearsal';
const tenant='12345678-1234-4234-8234-123456789abc',hostname='qa-one-isusu.lightworldtech.com';
const trialEnv={...env,ISUSU_SUBSCRIPTION_MODE:'bound_trial_rehearsal',ISUSU_SAAS_TENANT_ID:tenant,ISUSU_SAAS_HOSTNAME:hostname,
 ISUSU_SAAS_MIN_REVISION:'1',ISUSU_SAAS_READER_URL:'postgresql://lwsaas_product_'+tenant.replaceAll('-','')+':synthetic@127.0.0.1:5432/lightworld_saas?schema=saas'};
test('subscription rehearsal only accepts an independently configured matching dedicated workspace',()=>{
 const boundary=deploymentBoundary(env);
 assert.equal(subscriptionRehearsalConfig(boundary,env),null);
 const config=subscriptionRehearsalConfig(boundary,trialEnv)!;
 assert.equal(config.tenant,tenant);assert.equal(new URL(config.url).searchParams.get('connection_limit'),'2');
 for(const patch of [{ISUSU_SUBSCRIPTION_MODE:'commercial'},{ISUSU_SAAS_HOSTNAME:'other-isusu.lightworldtech.com'},
 {ISUSU_SAAS_READER_URL:trialEnv.ISUSU_SAAS_READER_URL.replace('lightworld_saas','isusupro_qa_one')},
 {ISUSU_SAAS_READER_URL:trialEnv.ISUSU_SAAS_READER_URL.replace('127.0.0.1','example.invalid')},
 {ISUSU_SAAS_READER_URL:trialEnv.ISUSU_SAAS_READER_URL+'&options=foo'},{ISUSU_SAAS_MIN_REVISION:'0'}]){
  assert.throws(()=>subscriptionRehearsalConfig(boundary,{...trialEnv,...patch}),/not verified/);
 }
 assert.throws(()=>subscriptionRehearsalConfig({kind:'sqlite_preview'},trialEnv),/not verified/);
 assert.throws(()=>subscriptionRehearsalConfig(boundary,{...env,ISUSU_SAAS_TENANT_ID:tenant}),/not verified/);
});
const begin=Date.UTC(2026,11,3),end=begin+15*86400000;
const row={product:'isusupro',tenant,hostname,package:'starter',revision:1n,state:'trial',startsAt:new Date(begin),
 paidUntil:new Date(end),graceUntil:new Date(end),modules:['core_savings','loans','payroll'],users:100,branches:30};
test('server-authoritative exact expiry and paid conversion gate',()=>{
 const identity={tenant,hostname,minimumRevision:1};
 for(const at of [begin,begin+7*86400000,end-1])assert.equal(evaluateSubscriptionRow([row],identity,at,at).status,200);
 assert.equal(evaluateSubscriptionRow([row],identity,end,end).status,402);
 const paid={...row,state:'paid',revision:2n,startsAt:new Date(end),paidUntil:new Date(end+30*86400000),graceUntil:new Date(end+30*86400000)};
 assert.equal(evaluateSubscriptionRow([paid],identity,end,end).status,200);
 assert.equal(evaluateSubscriptionRow([{...paid,state:'revoked'}],identity,end,end).status,403);
});
test('missing, foreign, stale, malformed and downgraded responses fail closed',()=>{
 const identity={tenant,hostname,minimumRevision:1};
 for(const rows of [[],[row,row],[{...row,tenant:'other'}],[{...row,hostname:'other-isusu.lightworldtech.com'}],
 [{...row,product:'iedupro'}],[{...row,modules:[]}],[{...row,paidUntil:new Date(begin+7*86400000)}],
 [{...row,state:'suspended'}]])assert.equal(evaluateSubscriptionRow(rows,identity,begin,begin).status,403);
 assert.equal(evaluateSubscriptionRow([row],{...identity,minimumRevision:2},begin,begin).status,403);
 assert.equal(evaluateSubscriptionRow([row],identity,begin,begin+5001).status,503);
});

import {assertRouteCoverage,type RouteEvidence} from './route-coverage';
const login:RouteEvidence={controller:'AuthController',handler:'login',path:'auth/login',method:1,publicKind:'login',hasJwtGuard:false};
const health:RouteEvidence={controller:'HealthController',handler:'check',path:'health',method:0,publicKind:'health',hasJwtGuard:false};
const protectedRoute:RouteEvidence={controller:'JournalController',handler:'list',path:'journal',method:0,publicKind:null,hasJwtGuard:true};
test('route coverage requires JWT guard for every business handler',()=>{
 assert.deepEqual(assertRouteCoverage([login,health,protectedRoute]),{total:3,guarded:1,publicRoutes:2});
 assert.throws(()=>assertRouteCoverage([login,health,{...protectedRoute,hasJwtGuard:false}]),/missing subscription-aware/);
 assert.throws(()=>assertRouteCoverage([login,health,protectedRoute,{...protectedRoute,handler:'newFinancialAction',hasJwtGuard:false,method:1}]),/missing subscription-aware/);
});
test('route coverage rejects incomplete inventories and changed public exceptions',()=>{
 for(const rows of [[],[login,health],[health,protectedRoute],[login,protectedRoute],[login,health,protectedRoute,protectedRoute],
 [{...login,path:'auth/admin-login'},health,protectedRoute],[login,{...health,method:1},protectedRoute],
 [login,health,{...protectedRoute,path:['journal','other']}]]){
  assert.throws(()=>assertRouteCoverage(rows));
 }
});
