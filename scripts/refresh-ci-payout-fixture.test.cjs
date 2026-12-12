const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixtureGuard,rebaseSnapshot,refresh}=require('./refresh-ci-payout-fixture.cjs');
const {planCycle}=require('../mini-services/isusu-api/dist/modules/susu/cycle-plan.js');
const env={CI:'true',GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',ISUSU_ALLOW_DEMO_SEED:'1',JWT_SECRET:'ci-only-ephemeral-key-not-for-deployment-0000',DATABASE_URL:'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci_transfer?schema=public'};
const snapshot=firstPeriod=>JSON.stringify(planCycle({members:['usr-001','usr-002'],order:['usr-001','usr-002'],memberCount:2,totalRounds:2,frequency:'daily',amountP:100,firstPeriod,periodsPerRound:1,today:'0000-01-01'}));
const now=new Date('2026-12-12T00:01:25Z');
test('exact previous-day snapshot rebases across UTC midnight; same-day no-op',()=>{assert.equal(rebaseSnapshot(snapshot('2026-12-11'),now,planCycle),snapshot('2026-12-12'));assert.equal(rebaseSnapshot(snapshot('2026-12-12'),now,planCycle),snapshot('2026-12-12'));});
test('reject altered, stale or future schedule; refuse non-hosted or nonfixture database',()=>{for(const raw of [snapshot('2026-12-10'),snapshot('2026-12-13'),snapshot('2026-12-11').replace('"amountP":100','"amountP":200')])assert.throws(()=>rebaseSnapshot(raw,now,planCycle));fixtureGuard(env);for(const patch of [{CI:'false'},{RUNNER_ENVIRONMENT:'self-hosted'},{NODE_ENV:'production'},{DATABASE_URL:'postgresql://real@127.0.0.1:5432/live'}])assert.throws(()=>fixtureGuard({...env,...patch}));});
test('existing evidence prevents change; otherwise only schedule snapshot changes',async()=>{
 const draft={id:'fixture-draft',groupId:'grp-payout-qa',revision:1,status:'reviewed',preparedBy:'usr-003',reviewedBy:'usr-009',reviewedAt:now,reviewNote:'Synthetic schedule evidence',supersedesId:null,snapshotJson:snapshot('2026-12-11')};
 const group={name:'Synthetic funded round QA',description:'CI-only payout reconciliation fixture',status:'active',currentRound:1,totalRounds:2,memberCount:2,contributionFrequency:'daily',contributionAmountP:100,memberships:[{userId:'usr-001',role:'member',status:'active'},{userId:'usr-002',role:'member',status:'active'},{userId:'usr-003',role:'treasurer',status:'active'}],cycleAuthorization:{id:'fixture-auth',authorizedBy:'usr-011',note:'Synthetic schedule only',draft}};
 let writes=0,existing=1;
 const tx={susuGroup:{findUnique:async()=>group},contribution:{count:async()=>existing},susuPayoutDraft:{count:async()=>0},susuCycleDraft:{count:async()=>1,updateMany:async({where,data})=>{writes++;assert.equal(where.snapshotJson,draft.snapshotJson);assert.deepEqual(data,{snapshotJson:snapshot('2026-12-12')});return {count:1};}},auditLog:{count:async()=>0}};
 const db={$transaction:async fn=>fn(tx)};
 await assert.rejects(refresh(db,planCycle,now));assert.equal(writes,0);existing=0;assert.equal(await refresh(db,planCycle,now),'rebased_after_exact_transfer');assert.equal(writes,1);
});
