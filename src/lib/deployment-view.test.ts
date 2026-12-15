import {test} from 'node:test';import assert from 'node:assert/strict';import {deploymentView,allowsInstitutionRequest,pilotEnrollmentEnabled,mfaRehearsalEnabled} from './deployment-view';
test('dedicated deployment never renders the public demo',()=>{assert.equal(deploymentView({NODE_ENV:'production',ISUSU_PREVIEW_MODE:'1',ISUSU_INSTANCE_CODE:'qa_one'}),'institution');assert.equal(deploymentView({NODE_ENV:'production',ISUSU_PREVIEW_MODE:'1'}),'demo');for(const code of ['','Bad','../qa','qa-one','x'])assert.equal(deploymentView({NODE_ENV:'production',ISUSU_PREVIEW_MODE:'1',ISUSU_INSTANCE_CODE:code}),'unavailable');assert.equal(deploymentView({NODE_ENV:'production',ISUSU_INSTANCE_CODE:'qa_one'}),'unavailable');assert.equal(deploymentView({NODE_ENV:'development'}),'demo');});

test('dedicated pilot denies mutation by default',()=>{for(const method of ['GET','HEAD'])assert.equal(allowsInstitutionRequest(method,['loans']),true);for(const path of [['auth','login'],['auth','logout']])assert.equal(allowsInstitutionRequest('POST',path),true);for(const path of [['loans','apply'],['auth','sessions','revoke'],['auth','login','extra'],['auth/login'],['auth','LOGIN'],[]])assert.equal(allowsInstitutionRequest('POST',path),false);for(const method of ['PATCH','PUT','DELETE'])assert.equal(allowsInstitutionRequest(method,['auth','login']),false);});

test('enrollment is explicitly restricted to the internal pilot and exact POST route',()=>{
 const env={NODE_ENV:'production',ISUSU_PREVIEW_MODE:'1',ISUSU_INSTANCE_CODE:'lightworld_pilot',ISUSU_PILOT_ENROLLMENT:'1'};
 assert.equal(pilotEnrollmentEnabled(env),true);
 for(const patch of [{ISUSU_INSTANCE_CODE:'other'},{ISUSU_PILOT_ENROLLMENT:'0'},{NODE_ENV:'development'},{ISUSU_PREVIEW_MODE:'0'}])assert.equal(pilotEnrollmentEnabled({...env,...patch}),false);
 assert.equal(allowsInstitutionRequest('POST',['users','pilot-enrollment']),false);
 assert.equal(allowsInstitutionRequest('POST',['users','pilot-enrollment'],true),true);
 for(const path of [['users','pilot-enrollment','other'],['users','directory'],['loans','apply']])assert.equal(allowsInstitutionRequest('POST',path,true),false);
 assert.equal(allowsInstitutionRequest('PUT',['users','pilot-enrollment'],true),false);
});

test('institution MFA routes require explicit opt-in and never grant financial writes',()=>{
 const env={NODE_ENV:'production',ISUSU_PREVIEW_MODE:'1',ISUSU_INSTANCE_CODE:'qa_one',ISUSU_MFA_REHEARSAL:'1'};
 assert.equal(mfaRehearsalEnabled(env),true);
 for(const patch of [{ISUSU_MFA_REHEARSAL:'0'},{NODE_ENV:'development'},{ISUSU_INSTANCE_CODE:undefined},{ISUSU_PREVIEW_MODE:'0'}])assert.equal(mfaRehearsalEnabled({...env,...patch}),false);
 for(const leaf of ['begin','confirm']){
  assert.equal(allowsInstitutionRequest('POST',['auth','mfa',leaf]),false);
  assert.equal(allowsInstitutionRequest('POST',['auth','mfa',leaf],false,true),true);
  assert.equal(allowsInstitutionRequest('PUT',['auth','mfa',leaf],false,true),false);
 }
 for(const path of [['auth','mfa','reset'],['auth','mfa','begin','extra'],['loans','apply'],['users','pilot-enrollment']])assert.equal(allowsInstitutionRequest('POST',path,false,true),false);
});
