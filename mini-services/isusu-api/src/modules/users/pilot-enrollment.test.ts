import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pilotEnrollmentMode,parsePilotEnrollment} from './pilot-enrollment';
const env={NODE_ENV:'production',ISUSU_DEPLOYMENT_CLASS:'synthetic_preview',ISUSU_INSTANCE_CODE:'lightworld_pilot',ISUSU_PILOT_ENROLLMENT:'1',DATABASE_URL:'postgresql://isusupro_lightworld_pilot_app:fixture@127.0.0.1:5432/isusupro_lightworld_pilot?schema=public'};
test('pilot enrollment requires exact deployment class, database and explicit flag',()=>{
 assert.equal(pilotEnrollmentMode(env),'internal_pilot');
 for(const patch of [{ISUSU_PILOT_ENROLLMENT:'0'},{ISUSU_INSTANCE_CODE:'other'},{DATABASE_URL:'file:/var/lib/isusupro-preview/preview.db'},{ISUSU_SUBSCRIPTION_MODE:'bound_trial_rehearsal'},{ISUSU_SAAS_TENANT_ID:'other'},{API_BIND_HOST:'0.0.0.0'}])assert.equal(pilotEnrollmentMode({...env,...patch}),null);
 assert.equal(pilotEnrollmentMode({CI:'true',GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',DATABASE_URL:'file:/tmp/isusu-ci.db'}),'disposable_fixture');
 assert.equal(pilotEnrollmentMode({CI:'true',GITHUB_ACTIONS:'true',DATABASE_URL:'file:/tmp/isusu-ci.db'}),null);
});
test('enrollment input permits only exact fields and explicit non-admin roles',()=>{
 const input={name:'Fixture Member',email:'MEMBER@example.invalid',phone:'0250000002',role:'customer',pin:'739251',adminPin:'837261'};
 assert.equal(parsePilotEnrollment(input).email,'member@example.invalid');
 for(const patch of [{role:'admin'},{role:'unknown'},{pin:'123456'},{pin:'837261'},{pin:739251},{name:' bad'},{email:'invalid'},{phone:'+233250000002'},{branch:'Other'},{kycLevel:'full'}])assert.throws(()=>parsePilotEnrollment({...input,...patch}));
});
