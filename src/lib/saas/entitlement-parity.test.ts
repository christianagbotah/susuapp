import {test,expect} from 'bun:test';
import {plans,features} from './catalog';
import {verifiedPackageModules,trialFeatures} from '../../../mini-services/isusu-api/src/config/subscription-features';
test('backend package entitlement policy exactly matches the customer-facing proposed catalogue',()=>{
 for(const plan of plans){
  const cap=plan.branches??10000;
  expect(verifiedPackageModules(plan.id,'paid',[...plan.features],cap)).toBe(true);
  expect(verifiedPackageModules(plan.id,'paid',[...plan.features],cap+1)).toBe(false);
  for(const feature of plan.features)expect(verifiedPackageModules(plan.id,'paid',plan.features.filter(f=>f!==feature),cap)).toBe(false);
  for(const feature of features.filter(f=>!plan.features.includes(f)))expect(verifiedPackageModules(plan.id,'paid',[...plan.features,feature],cap)).toBe(false);
  expect(verifiedPackageModules(plan.id,'trial',[...trialFeatures],cap)).toBe(true);
 }
});
