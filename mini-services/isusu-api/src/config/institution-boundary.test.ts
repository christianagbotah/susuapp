import {test} from 'node:test';import assert from 'node:assert/strict';import {deploymentBoundary,verifyPostgresBoundary,verifySchemaBoundary} from './institution-boundary';
const env={NODE_ENV:'production',ISUSU_INSTANCE_CODE:'qa_one',ISUSU_DEPLOYMENT_CLASS:'synthetic_preview',DATABASE_URL:'postgresql://isusupro_qa_one_app:fixture@127.0.0.1:5432/isusupro_qa_one?schema=public'};
test('only known SQLite preview or explicitly dedicated local PostgreSQL allowed in deployed runtime',()=>{assert.equal(deploymentBoundary({NODE_ENV:'production',DATABASE_URL:'file:/var/lib/isusupro-preview/preview.db'}).kind,'sqlite_preview');assert.deepEqual(deploymentBoundary(env),{kind:'postgres_preview',database:'isusupro_qa_one',role:'isusupro_qa_one_app'});for(const patch of [{DATABASE_URL:'file:/tmp/other.db'},{ISUSU_DEPLOYMENT_CLASS:'commercial'},{ISUSU_INSTANCE_CODE:'qa_two'},{API_BIND_HOST:'0.0.0.0'},{DATABASE_URL:env.DATABASE_URL.replace('127.0.0.1','db.example.invalid')},{DATABASE_URL:env.DATABASE_URL+'&options=foo'}])assert.throws(()=>deploymentBoundary({...env,...patch}),/boundary not verified/);});
test('actual database identity and least-privilege role proof must match; cross-instance connect rejected',()=>{const b={kind:'postgres_preview',database:'isusupro_qa_one',role:'isusupro_qa_one_app'} as const;const row={database:b.database,role:b.role,superuser:false,createRole:false,createDb:false,replication:false,bypassRls:false,otherInstanceConnect:false,roleMembership:false,databaseCreate:false,schemaCreate:false,ownsRelations:false};assert.doesNotThrow(()=>verifyPostgresBoundary(b,[row]));for(const patch of [{database:'isusupro_qa_two'},{role:'postgres'},{superuser:true},{createRole:true},{createDb:true},{replication:true},{bypassRls:true},{otherInstanceConnect:true},{roleMembership:true},{databaseCreate:true},{schemaCreate:true},{ownsRelations:true}])assert.throws(()=>verifyPostgresBoundary(b,[{...row,...patch}]));assert.throws(()=>verifyPostgresBoundary(b,[]));});

test('schema proof requires exact migrated domain tables, runtime DML and no migration metadata access',()=>{const yes={canRead:true,canInsert:true,canUpdate:true,canDelete:true},no={canRead:false,canInsert:false,canUpdate:false,canDelete:false};const rows=[{name:'User',...yes},{name:'Wallet',...yes},{name:'_prisma_migrations',...no}];assert.doesNotThrow(()=>verifySchemaBoundary(['User','Wallet'],rows));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],rows.slice(1)));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],[...rows,{name:'Unexpected',...yes}]));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],rows.map(r=>r.name==='Wallet'?{...r,canUpdate:false}:r)));assert.throws(()=>verifySchemaBoundary(['User','Wallet'],rows.map(r=>r.name==='_prisma_migrations'?{...r,canRead:true}:r)));});

import {subscriptionRehearsalConfig,evaluateSubscriptionRow,verifyReaderPrivilegeProof,type ReaderPrivilegeProof} from './subscription-rehearsal';
import {trialFeatures,verifiedSoftwareModules,verifiedPackageModules,moduleAllows,capacityReview} from './subscription-features';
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
 paidUntil:new Date(end),graceUntil:new Date(end),modules:[...trialFeatures],users:100,branches:30};
test('server-authoritative exact expiry and paid conversion gate',()=>{
 const identity={tenant,hostname,minimumRevision:1};
 for(const at of [begin,begin+7*86400000,end-1])assert.equal(evaluateSubscriptionRow([row],identity,at,at).status,200);
 assert.equal(evaluateSubscriptionRow([row],identity,end,end).status,402);
 const paid={...row,state:'paid',revision:2n,startsAt:new Date(end),paidUntil:new Date(end+30*86400000),graceUntil:new Date(end+30*86400000),modules:['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture','loans','field_agents'],branches:3};
 assert.equal(evaluateSubscriptionRow([paid],identity,end,end).status,200);
 for(const patch of [{modules:[...trialFeatures]},{branches:4},{package:'unknown'},{modules:paid.modules.filter(x=>x!=='loans')},{modules:[...paid.modules,'custom_domain']}])assert.equal(evaluateSubscriptionRow([{...paid,...patch}],identity,end,end).status,403);
 assert.equal(evaluateSubscriptionRow([{...paid,state:'revoked'}],identity,end,end).status,403);
});
test('missing, foreign, stale, malformed and downgraded responses fail closed',()=>{
 const identity={tenant,hostname,minimumRevision:1};
 for(const rows of [[],[row,row],[{...row,tenant:'other'}],[{...row,hostname:'other-isusu.lightworldtech.com'}],
 [{...row,product:'iedupro'}],[{...row,modules:[]}],[{...row,paidUntil:new Date(begin+7*86400000)}],
 [{...row,state:'suspended'}],[{...row,package:'unknown'}],[{...row,branches:10001}]])assert.equal(evaluateSubscriptionRow(rows,identity,begin,begin).status,403);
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

test('full-feature trial and paid package features are enforced without client tier claims',()=>{
 const starter=['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture','loans','field_agents'];
 assert.equal(verifiedSoftwareModules([...trialFeatures],'trial'),true);
 assert.equal(verifiedSoftwareModules(starter,'trial'),false);
 assert.equal(verifiedSoftwareModules([...trialFeatures,'custom_domain'],'trial'),false);
 assert.equal(verifiedSoftwareModules(starter,'paid'),true);
 assert.equal(verifiedSoftwareModules(['core_savings'],'paid'),false);
 assert.equal(moduleAllows(starter,'paid','payroll/runs',0),false);
 assert.equal(moduleAllows(starter,'paid','journal',0),true);
 assert.equal(moduleAllows(starter,'paid','journal',1),false);
 assert.equal(moduleAllows(starter,'paid','loans',1),true);
 assert.equal(moduleAllows([...trialFeatures],'trial','payroll/runs',1),true);
 assert.equal(moduleAllows([...trialFeatures],'trial','unknown',0),false);
 assert.equal(moduleAllows([...trialFeatures],'trial','toString',0),false);
 assert.equal(moduleAllows([...trialFeatures],'trial','payroll','1'),false);
});
test('downgrade capacity review preserves existing users and branches',()=>{
 assert.deepEqual(capacityReview(20,3,1),{verified:true,allowAddition:false,retainExisting:true,overLimit:17});
 assert.equal(capacityReview(3,3,1).allowAddition,false);
 assert.equal(capacityReview(2,3,1).allowAddition,true);
 assert.equal(capacityReview('2',3,1).verified,false);
 assert.equal(capacityReview(2,3,-1).verified,false);
});

test('new payment routes have explicit trial and paid entitlement classification',()=>{
 const starter=['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture','loans','field_agents'];
 for(const [root,method,leaf] of [['integrations/payments',0,'my-wallet-payments'],['integrations/payments',0,'reconciliation-evidence'],['integrations/payments/refund-reviews',0,''],['integrations/payments/refund-reviews',1,''],['integrations/payments/refund-reviews',1,':id/decision']] as const)assert.equal(moduleAllows([...trialFeatures],'trial',root,method,leaf),true);
 assert.equal(moduleAllows(starter,'paid','integrations/payments',0,'my-wallet-payments'),true);
 assert.equal(moduleAllows(starter,'paid','integrations/payments',0,'reconciliation-evidence'),false);
 assert.equal(moduleAllows(starter,'paid','integrations/payments/refund-reviews',1,''),false);
 assert.equal(moduleAllows([...starter,'advanced_accounting'],'paid','integrations/payments/refund-reviews',1,':id/decision'),true);
 for(const [root,method,leaf] of [['integrations/payments',0,'unknown'],['integrations/payments',1,'my-wallet-payments'],['integrations/payments/refund-reviews',1,'send-money'],['integrations/payments/refund-reviews',2,''],['integrations/payments',0,null]] as const)assert.equal(moduleAllows([...trialFeatures],'trial',root,method,leaf),false);
});

test('exact package catalog, trial override and paid branch caps deny over-entitlement',()=>{
 const starter=['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture','loans','field_agents'];
 assert.equal(verifiedPackageModules('starter','paid',starter,3),true);
 assert.equal(verifiedPackageModules('starter','paid',starter,4),false);
 assert.equal(verifiedPackageModules('starter','paid',[...starter,'payroll'],3),false);
 assert.equal(verifiedPackageModules('starter','paid',starter.slice(0,-1),3),false);
 assert.equal(verifiedPackageModules('starter','trial',[...trialFeatures],30),true);
 assert.equal(verifiedPackageModules('unrecognized','trial',[...trialFeatures],30),false);
 assert.equal(verifiedPackageModules('toString','paid',starter,3),false);
 assert.equal(verifiedPackageModules('starter','paid',starter,'3'),false);
});

test('central reader must prove exact identity and no direct or inherited excess authority',()=>{
 const role='lwsaas_product_'+tenant.replaceAll('-','');
 const proof:ReaderPrivilegeProof={database:'lightworld_saas',role,sessionRole:role,canLogin:true,superuser:false,createRole:false,createDb:false,replication:false,bypassRls:false,exactReaderMembership:true,unsafeMembership:false,unsafeReaderGroup:false,databaseCreateOrTemp:false,schemaCreate:false,domainConnect:false,relationAccess:false,sequenceAccess:false,boundFunction:true,otherFunction:false};
 assert.doesNotThrow(()=>verifyReaderPrivilegeProof(tenant,[proof]));
 for(const [key,value] of Object.entries(proof)) {
  if(typeof value==='boolean')assert.throws(()=>verifyReaderPrivilegeProof(tenant,[{...proof,[key]:!value}]),key);
  else assert.throws(()=>verifyReaderPrivilegeProof(tenant,[{...proof,[key]:'foreign'}]),key);
 }
 for(const rows of [null,[],[proof,proof],[{}],[{...proof,relationAccess:null}]])assert.throws(()=>verifyReaderPrivilegeProof(tenant,rows));
 assert.throws(()=>verifyReaderPrivilegeProof('23456789-1234-4234-8234-123456789abc',[proof]));
});
