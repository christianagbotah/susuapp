import {test} from 'node:test';import assert from 'node:assert/strict';import {deploymentView,allowsInstitutionRequest,pilotEnrollmentEnabled} from './deployment-view';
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
