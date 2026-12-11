import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plans,features} from './catalog';
import {verifiedPackageModules,trialFeatures} from '../../../mini-services/isusu-api/src/config/subscription-features';
test('backend package entitlement policy exactly matches the customer-facing proposed catalogue',()=>{
 for(const plan of plans){
  const cap=plan.branches??10000;
  assert.equal(verifiedPackageModules(plan.id,'paid',[...plan.features],cap),true);
  assert.equal(verifiedPackageModules(plan.id,'paid',[...plan.features],cap+1),false);
  for(const feature of plan.features)assert.equal(verifiedPackageModules(plan.id,'paid',plan.features.filter(f=>f!==feature),cap),false);
  for(const feature of features.filter(f=>!plan.features.includes(f)))assert.equal(verifiedPackageModules(plan.id,'paid',[...plan.features,feature],cap),false);
  assert.equal(verifiedPackageModules(plan.id,'trial',[...trialFeatures],cap),true);
 }
});
