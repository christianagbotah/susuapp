import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePaymentEvidence} from './payment-reconciliation-evidence';
const zero={pending:0,processing:0,success:0,failed:0,cancelled:0,expired:0,review:0};
const bucket={mode:'sandbox',total:1,statusCounts:{...zero,success:1},recordedLinkMatches:1,unresolved:0,exceptions:0,terminalWithoutSettlement:0};
const empty={...bucket,mode:'live',total:0,statusCounts:zero,recordedLinkMatches:0};
const refundZero={total:0,pending:0,reviewedUnposted:0,rejected:0,postedMatches:0,exceptions:0,postedAmountP:0};
const value={scope:'recorded_payment_reconciliation_evidence_only',authorization:'not_authorized',asOf:'2026-12-05T00:00:00Z',coverage:'recorded_rows_only',total:1,buckets:[bucket,empty],refundEvidence:[{...refundZero,mode:'sandbox'},{...refundZero,mode:'live'}],callbackRecovery:{recorded:0,awaitingStatus:0,verifiedAwaitingSettlement:0,settled:0,exceptions:0}};
test('reconciliation projection verifies counts and separates modes',()=>{const r=parsePaymentEvidence(value);assert.equal(r.buckets[0].recordedLinkMatches,1);assert.equal(r.buckets[1].total,0);assert.equal(r.total,1);});
test('malformed or overstated evidence rejected',()=>{for(const bad of [{...value,authorization:'authorized'},{...value,total:2},{...value,coverage:'empty'},{...value,buckets:[bucket,bucket]},{...value,buckets:[{...bucket,recordedLinkMatches:0},empty]},{...value,buckets:[{...bucket,statusCounts:{...zero,pending:1}},empty]},{...value,buckets:[{...bucket,exceptions:-1},empty]}])assert.throws(()=>parsePaymentEvidence(bad));});
test('empty is not a verified settlement',()=>{assert.equal(parsePaymentEvidence({...value,total:0,coverage:'empty',buckets:[{...empty,mode:'sandbox'},empty]}).coverage,'empty');});

test('callback recovery is bounded and independently reconciled',()=>{assert.equal(parsePaymentEvidence({...value,callbackRecovery:{recorded:1,awaitingStatus:0,verifiedAwaitingSettlement:0,settled:1,exceptions:0}}).callbackRecovery.settled,1);for(const c of [{recorded:2,awaitingStatus:0,verifiedAwaitingSettlement:0,settled:2,exceptions:0},{recorded:1,awaitingStatus:0,verifiedAwaitingSettlement:0,settled:0,exceptions:0},{recorded:1,awaitingStatus:-1,verifiedAwaitingSettlement:0,settled:2,exceptions:0}])assert.throws(()=>parsePaymentEvidence({...value,callbackRecovery:c}));});

test('refund evidence stays separate from collection counts and rejects impossible amounts or live matches',()=>{const b={...refundZero,mode:'sandbox',total:1,postedMatches:1,postedAmountP:400};assert.equal(parsePaymentEvidence({...value,refundEvidence:[b,value.refundEvidence[1]]}).refundEvidence[0].postedAmountP,400);for(const bad of [{...b,postedAmountP:0},{...b,total:2},{...b,mode:'live'}])assert.throws(()=>parsePaymentEvidence({...value,refundEvidence:[bad,value.refundEvidence[1]]}));});
