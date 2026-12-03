import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAccrualPosting,currentCatalogEvidence,syntheticPayrollAccrualAllowed} from './accrual-posting';
import {draftPensionReport} from './tier2-report';
import {catalogVersion} from '../journal/account-catalog';
const staff=[{id:'a',staffCode:'QA',name:'Synthetic',memberships:[{memberId:'QA',effectiveMonth:'2026-09',provider:{id:'p',name:'QA',schemeName:'QA',schemeReference:'QA'}}]}];
const base=draftPensionReport('2026-11',staff,[{staffId:'a',basicP:450000,cashAllowancesP:120000}]);
const totals=Object.fromEntries(['grossP','employeePensionP','employerPensionP','tier1P','tier2P','payeP','netP','employerCostP'].map(k=>[k,base.rows[0][k as 'grossP']]));
const snapshot={...base,totals,statutoryIdentitySnapshot:[{staffId:'a',ssnitNumber:'QA',taxpayerReference:'QA'}]};
const now=new Date('2026-12-03T12:00:00Z'),at=new Date('2026-12-02T00:00:00Z');
const run={id:'r',period:'2026-11',status:'reviewed',policyId:'GH-2026-09-REGULAR-DRAFT-v1',snapshotJson:JSON.stringify(snapshot),preparedBy:'maker',reviewedBy:'checker',reviewedAt:at,reviewNote:'Synthetic review'};
const e=currentCatalogEvidence(),catalog={id:'c',version:catalogVersion,status:'reviewed',snapshotJson:e.json,snapshotHash:e.hash,preparedBy:'maker',reviewedBy:'checker',reviewedAt:at,reviewNote:'Synthetic chart review'};
test('reviewed complete accrual binds exact amounts and historical period end',()=>{
 const p=buildAccrualPosting(run,catalog,now);
 assert.equal(p.totalP,628500);
 assert.equal(p.postingDate.toISOString(),'2026-11-30T23:59:59.999Z');
 assert.equal(p.lines.filter(l=>l.side==='credit').reduce((a,l)=>a+l.amountP,0),628500);
 assert.equal(p.snapshotHash.length,64);
 assert.notEqual(buildAccrualPosting({...run,reviewNote:'Different reviewed note'},catalog,now).snapshotHash,p.snapshotHash);
});
test('rejects future or self review, corrupt catalog, missing statutory identity and incomplete periods',()=>{
 for(const r of [{...run,reviewedBy:'maker'},{...run,reviewedAt:new Date('2026-12-04')},{...run,reviewedAt:new Date(NaN)},{...run,status:'draft'},{...run,snapshotJson:JSON.stringify({...snapshot,statutoryIdentitySnapshot:[]})}])assert.throws(()=>buildAccrualPosting(r,catalog,now));
 assert.throws(()=>buildAccrualPosting(run,{...catalog,snapshotHash:'a'.repeat(64)},now));
 assert.throws(()=>buildAccrualPosting(run,catalog,new Date('2026-11-30')));
});
test('historical accrual gate permits disposable CI only',()=>{
 const env={CI:'true',GITHUB_ACTIONS:'true',ISUSU_ALLOW_DEMO_SEED:'1',ISUSU_SYNTHETIC_PAYROLL_POSTING:'1',DATABASE_URL:'file:/tmp/isusu-ci.db'};
 assert.equal(syntheticPayrollAccrualAllowed(env),true);
 for(const patch of [{NODE_ENV:'production'},{CI:undefined},{GITHUB_ACTIONS:undefined},{ISUSU_SYNTHETIC_PAYROLL_POSTING:undefined},{DATABASE_URL:'file:/var/lib/isusupro-preview/preview.db'}])assert.equal(syntheticPayrollAccrualAllowed({...env,...patch}),false);
});
