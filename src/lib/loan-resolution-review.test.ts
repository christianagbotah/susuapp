import {test} from 'node:test';import assert from 'node:assert/strict';import {validateResolutionReport,confirmResolutionAction,type ResolutionReport,type ResolutionRow} from './loan-resolution-review';
const hash='a'.repeat(64);
const row:ResolutionRow={id:'r',loanId:'l',requestId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',revision:1,kind:'negotiated_settlement',recoveryP:9000,principalP:10000,interestP:1000,principalRecoveryP:8500,interestRecoveryP:500,principalConcessionP:1500,interestConcessionP:500,sourceHash:hash,loanStatus:'active',preparationNote:'Synthetic proposal',status:'pending',reviewedAt:null,reviewNote:null,createdAt:'2026-12-01T00:00:00Z',sourceCurrent:true,independentReview:false};
const r:ResolutionReport={scope:'loan_resolution_review_only',authorization:'not_authorized',loanId:'l',loanStatus:'active',source:{sourceHash:hash,principalP:10000,interestP:1000,daysPastDue:1,writeOffEligible:false},rows:[row]};
test('resolution evidence preserves exact owner, revision, current source and arithmetic',()=>{
 assert.equal(validateResolutionReport(r,'l'),r);assert.throws(()=>validateResolutionReport(r,'other'));
 for(const p of [{principalRecoveryP:8499},{revision:2},{sourceHash:'b'.repeat(64)},{kind:'write_off' as const},{status:'reviewed' as const}])assert.throws(()=>validateResolutionReport({...r,rows:[{...row,...p}]},'l'));
 assert.throws(()=>validateResolutionReport({...r,source:null},'l'));
});
test('prepare and independent decision require exact server readback',()=>{
 const a={kind:'prepare' as const,requestId:row.requestId,resolution:row.kind,recoveryP:row.recoveryP,sourceHash:hash,note:row.preparationNote,revision:1};
 const o={id:row.id,status:'pending',authorization:'not_authorized'};
 assert.equal(confirmResolutionAction(r,a,o),row);assert.throws(()=>confirmResolutionAction(r,{...a,recoveryP:1},o));
 const f:ResolutionRow={...row,status:'reviewed',reviewedAt:'2026-12-01T00:01:00Z',reviewNote:'Independent review',independentReview:true};
 const rr={...r,rows:[f]};validateResolutionReport(rr,'l');assert.equal(confirmResolutionAction(rr,{kind:'decision',id:f.id,decision:'reviewed',note:f.reviewNote!},{...o,status:'reviewed'}),f);
 assert.throws(()=>confirmResolutionAction(rr,{kind:'decision',id:f.id,decision:'reviewed',note:'Different note'},{...o,status:'reviewed'}));
});
