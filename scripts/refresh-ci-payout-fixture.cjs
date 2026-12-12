// Date-sensitive synthetic schedule preparation, only on disposable hosted CI.
// Transfer verification MUST finish before this test-only adjustment. No real
// collection, wallet, journal, authorization status or historical evidence changes.
const assert=require('node:assert/strict');
const id='grp-payout-qa',members=['usr-001','usr-002'];
const allowed=new Set(['file:/tmp/isusu-ci.db','postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public','postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci_transfer?schema=public']);
function fixtureGuard(env){
 if(env.CI!=='true'||env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='github-hosted'||env.NODE_ENV==='production'||env.ISUSU_ALLOW_DEMO_SEED!=='1'||env.JWT_SECRET!=='ci-only-ephemeral-key-not-for-deployment-0000'||!allowed.has(env.DATABASE_URL))throw Error('Disposable hosted financial fixture required');
}
function rebaseSnapshot(raw,now,planCycle){
 const today=now.toISOString().slice(0,10),yesterday=new Date(now.getTime()-86400000).toISOString().slice(0,10);
 const old=JSON.parse(raw);
 if(typeof old.firstPeriod!=='string'||old.firstPeriod>today||old.firstPeriod<yesterday)throw Error('Fixture schedule is outside the expected one-day CI window');
 const build=firstPeriod=>planCycle({members,order:members,memberCount:2,totalRounds:2,frequency:'daily',amountP:100,firstPeriod,periodsPerRound:1,today:'0000-01-01'});
 assert.equal(JSON.stringify(build(old.firstPeriod)),raw,'Original synthetic schedule must match exactly');
 return JSON.stringify(build(today));
}
async function refresh(prisma,planCycle,now=new Date()){
 return prisma.$transaction(async tx=>{
  const g=await tx.susuGroup.findUnique({where:{id},include:{memberships:true,cycleAuthorization:{include:{draft:true}}}});
  if(!g||g.name!=='Synthetic funded round QA'||g.description!=='CI-only payout reconciliation fixture'||g.status!=='active'||g.currentRound!==1||g.totalRounds!==2||g.memberCount!==2||g.contributionFrequency!=='daily'||g.contributionAmountP!==100)throw Error('Unexpected synthetic fixture group');
  assert.deepEqual(g.memberships.map(m=>[m.userId,m.role,m.status]).sort(),[['usr-001','member','active'],['usr-002','member','active'],['usr-003','treasurer','active']]);
  const a=g.cycleAuthorization,d=a?.draft;
  if(!a||a.authorizedBy!=='usr-011'||a.note!=='Synthetic schedule only'||!d||d.groupId!==id||d.revision!==1||d.status!=='reviewed'||d.preparedBy!=='usr-003'||d.reviewedBy!=='usr-009'||!d.reviewedAt||d.reviewNote!=='Synthetic schedule evidence'||d.supersedesId!==null)throw Error('Unexpected synthetic fixture schedule authority');
  const [collections,payouts,drafts,audit]=await Promise.all([tx.contribution.count({where:{groupId:id}}),tx.susuPayoutDraft.count({where:{groupId:id}}),tx.susuCycleDraft.count({where:{groupId:id}}),tx.auditLog.count({where:{entityId:{in:[id,d.id,a.id]}}})]);
  if(collections||payouts||drafts!==1||audit)throw Error('Fixture has existing collection, payout or audit evidence');
  const next=rebaseSnapshot(d.snapshotJson,now,planCycle);
  if(next===d.snapshotJson)return 'already_current';
  const result=await tx.susuCycleDraft.updateMany({where:{id:d.id,groupId:id,status:'reviewed',snapshotJson:d.snapshotJson},data:{snapshotJson:next}});
  if(result.count!==1)throw Error('Concurrent synthetic fixture change');
  return 'rebased_after_exact_transfer';
 },{isolationLevel:'Serializable'});
}
module.exports={fixtureGuard,rebaseSnapshot,refresh};
if(require.main===module)(async()=>{
 fixtureGuard(process.env);
 const {prisma}=require('../mini-services/isusu-api/dist/data/persistence.js');
 const {planCycle}=require('../mini-services/isusu-api/dist/modules/susu/cycle-plan.js');
 try{console.log('Synthetic payout fixture schedule: '+await refresh(prisma,planCycle));}finally{await prisma.$disconnect();}
})().catch(()=>{console.error('Synthetic payout fixture refresh rejected');process.exitCode=1;});
