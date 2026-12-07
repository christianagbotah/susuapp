import {test} from 'node:test';import assert from 'node:assert/strict';import {validatePayoutReviews,nextPayoutRevision,confirmPayoutAction,type PayoutReviews,type PayoutAction} from './external-loan-payout-review';
const r:PayoutReviews={scope:'external_loan_payout_review_only',authorization:'not_authorized',loanStatus:'approved',rows:[{id:'fixture',loanId:'loan1',requestId:'fixture-request',revision:1,channel:'momo',amountP:98000,status:'pending',createdAt:'2026-12-06T10:00:00Z',reviewedAt:null,sourceCurrent:true,independentReview:false}]};
test('exact net quote and independent review only',()=>{assert.equal(validatePayoutReviews(r,'loan1').rows[0].amountP,98000);assert.throws(()=>validatePayoutReviews(r,'other'));assert.throws(()=>validatePayoutReviews({...r,loanStatus:'active'},'loan1'));assert.throws(()=>validatePayoutReviews({...r,rows:[{...r.rows[0],status:'reviewed'}]},'loan1'));assert.throws(()=>validatePayoutReviews({...r,rows:[{...r.rows[0],revision:2}]},'loan1'));});
test('historical review remains visible after internal settlement without current eligibility',()=>{const old={...r.rows[0],sourceCurrent:false,status:'reviewed' as const,reviewedAt:'2026-12-06T10:01:00Z',independentReview:true};assert.equal(validatePayoutReviews({...r,loanStatus:'active',rows:[old]},'loan1').rows[0].sourceCurrent,false);});

test('replacement is a new revision, even for the same channel',()=>{
 const rejected={...r.rows[0],status:'rejected' as const,reviewedAt:'2026-12-06T10:01:00Z',independentReview:true};
 const prior={...r,rows:[rejected]};
 assert.equal(nextPayoutRevision({...r,rows:[]}),1);
 assert.equal(nextPayoutRevision(prior),2);
 assert.throws(()=>nextPayoutRevision(r));
 assert.throws(()=>nextPayoutRevision({...prior,loanStatus:'active'}));
 const replacement={...r.rows[0],id:'next',requestId:'next-request',revision:2};
 const report=validatePayoutReviews({...r,rows:[replacement,rejected]},'loan1');
 const action:PayoutAction={kind:'prepare',channel:'momo',requestId:'next-request',revision:2};
 const outcome={id:'next',status:'pending',amountP:98000,authorization:'not_authorized'};
 assert.equal(confirmPayoutAction(report,action,outcome).id,'next');
 for(const wrong of [{...action,revision:1},{...action,channel:'bank' as const},{...action,requestId:'fixture-request'}])assert.throws(()=>confirmPayoutAction(report,wrong,outcome));
 assert.throws(()=>confirmPayoutAction(report,action,{...outcome,amountP:98001}));
 assert.throws(()=>confirmPayoutAction(report,action,{...outcome,authorization:'authorized'}));
 assert.throws(()=>confirmPayoutAction(prior,action,outcome));
 assert.equal(confirmPayoutAction(prior,{kind:'decision',id:'fixture',decision:'rejected'},{id:'fixture',status:'rejected',authorization:'not_authorized'}).id,'fixture');
 assert.throws(()=>confirmPayoutAction(prior,{kind:'decision',id:'next',decision:'rejected'},{id:'fixture',status:'rejected',authorization:'not_authorized'}));
});
