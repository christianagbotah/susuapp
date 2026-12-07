import {test} from 'node:test';import assert from 'node:assert/strict';import {refundAmountP,validateRefundSnapshot,confirmRefundAction,type RefundSnapshot,type RefundAction} from './refund-review';
test('exact decimal refund input',()=>{assert.equal(refundAmountP('12.34'),1234);assert.equal(refundAmountP('0.01'),1);for(const x of ['0','1.001','1e3','-1','21474836.48','NaN'])assert.throws(()=>refundAmountP(x));});
test('review is never payment authority and contradictions fail closed',()=>{const r:RefundSnapshot={scope:'recorded_refund_review_only',authorization:'not_authorized',rows:[{id:'one',requestId:'fixture-key',amountP:100,reasonCode:'customer_request',status:'pending',createdAt:'2026-12-06T10:00:00Z',reviewedAt:null,decisionCode:null,paymentIntent:{reference:'ISU-QA001',mode:'sandbox',provider:'hubtel'}}]};assert.equal(validateRefundSnapshot(r).rows.length,1);assert.throws(()=>validateRefundSnapshot({...r,rows:[{...r.rows[0],status:'reviewed'}]}));assert.throws(()=>validateRefundSnapshot({...r,rows:[r.rows[0],r.rows[0]]}));});

test('only exact recorded proposal or decision confirms success',()=>{
 const row:RefundSnapshot['rows'][number]={id:'one',requestId:'fixture-request-001',amountP:100,reasonCode:'customer_request',status:'pending',createdAt:'2026-12-06T10:00:00Z',reviewedAt:null,decisionCode:null,paymentIntent:{reference:'ISU-QA001',mode:'sandbox',provider:'hubtel'}};
 const snap:RefundSnapshot={scope:'recorded_refund_review_only',authorization:'not_authorized',rows:[row]};
 const action:RefundAction={kind:'prepare',reference:'ISU-QA001',amountP:100,reasonCode:'customer_request',requestId:row.requestId};
 const result={id:row.id,status:'pending',authorization:'not_authorized'};
 assert.equal(confirmRefundAction(snap,action,result).id,row.id);
 for(const wrong of [{...action,amountP:101},{...action,reference:'ISU-QA002'},{...action,requestId:'different'},{...action,reasonCode:'service_issue'}])assert.throws(()=>confirmRefundAction(snap,wrong,result));
 assert.throws(()=>confirmRefundAction({...snap,rows:[]},action,result));
 assert.throws(()=>confirmRefundAction(snap,action,{...result,authorization:'authorized'}));
 const decided={...row,status:'reviewed' as const,reviewedAt:'2026-12-06T10:01:00Z',decisionCode:'evidence_reviewed'};
 const done={...snap,rows:[decided]};
 assert.equal(confirmRefundAction(done,{kind:'decision',id:row.id,decision:'reviewed'},{...result,status:'reviewed'}).id,row.id);
 assert.throws(()=>confirmRefundAction(done,{kind:'decision',id:'foreign',decision:'reviewed'},{...result,status:'reviewed'}));
 assert.throws(()=>confirmRefundAction(done,{kind:'decision',id:row.id,decision:'rejected'},{...result,status:'reviewed'}));
});
