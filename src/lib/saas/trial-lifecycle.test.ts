import {test} from 'node:test';
import assert from 'node:assert/strict';
import {features,plans} from './catalog';
import {workspaceTrialOperationalAccess,offlinePolicy,type Acceptance} from './lifecycle';
import {privateTrialAccess,type VerifiedTrial,type TrialContext} from './trial-lifecycle';
const N=Date.UTC(2026,11,3), end=N+15*86400000;
const trial:VerifiedTrial={tenant:'12345678-1234-4234-8234-123456789abc',hostname:'adom-isusu.lightworldtech.com',
 product:'isusupro',package:'starter',revision:1,state:'trial',startsAt:N,expiresAt:end,observedAt:N,
 modules:features.filter(f=>f!=='custom_domain'&&f!=='client_hosting'),users:100,branches:30};
const ctx:TrialContext={tenant:trial.tenant,hostname:trial.hostname,minimumRevision:1,now:N,
 authenticated:true,owner:true,route:'business',revoked:false};
const acceptance:Acceptance={subscription:'trial',workspace:'ready',planId:'starter',branchCount:20,
 commercialSecurity:true,isolatedDatabase:true,verifiedAdmin:true,regulatoryAcceptance:true};
test('all selected tiers receive the full software catalog, without selected-tier limits',()=>{
 for(const p of plans){
  const r=workspaceTrialOperationalAccess({...acceptance,planId:p.id},{...trial,package:p.id},ctx);
  assert.equal(r.allowed,true);
  assert.ok(r.features.includes('payroll'));
  assert.ok(r.features.includes('sms'));
  assert.ok(!r.features.includes('client_hosting'));
 }
});
test('exact expiry locks business routes and permits authenticated owner billing only',()=>{
 const t={...trial,observedAt:end};
 assert.equal(workspaceTrialOperationalAccess(acceptance,t,{...ctx,now:end}).status,402);
 assert.equal(workspaceTrialOperationalAccess(acceptance,t,{...ctx,now:end,route:'billing'}).allowed,true);
 assert.equal(workspaceTrialOperationalAccess(acceptance,t,{...ctx,now:end,route:'billing',owner:false}).allowed,false);
 assert.equal(workspaceTrialOperationalAccess(acceptance,t,{...ctx,now:end,route:'support',authenticated:false}).allowed,false);
 assert.equal(workspaceTrialOperationalAccess(acceptance,{...t,observedAt:end-1},{...ctx,now:end-1}).allowed,true);
});
test('stale, malformed, revoked and cross-tenant evidence fail closed',()=>{
 for(const patch of [{revoked:true},{tenant:'other'},{minimumRevision:2},{now:N+30001},{hostname:'other-isusu.lightworldtech.com'}]){
  assert.equal(privateTrialAccess(trial,{...ctx,...patch}).allowed,false);
 }
 for(const patch of [{expiresAt:N+7*86400000},{modules:['loans']},{modules:[...trial.modules,'client_hosting']},{observedAt:N+1}]){
  assert.equal(privateTrialAccess({...trial,...patch},ctx).allowed,false);
 }
});
test('no bypass of existing workspace and financial controls',()=>{
 for(const patch of [{commercialSecurity:false},{isolatedDatabase:false},{verifiedAdmin:false},{regulatoryAcceptance:false},{workspace:'provisioning' as const},{branchCount:31}]){
  assert.equal(workspaceTrialOperationalAccess({...acceptance,...patch},trial,ctx).allowed,false);
 }
 for(const op of ['settle','approve','post','disburse','refund'])assert.equal(offlinePolicy(op).mode,'online_required');
});
