import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessPayout} from './payout-readiness';
const base={members:['a','b'],expectedMemberCount:2,periods:['2026-11-23','2026-11-24'],frequency:'daily',beneficiary:'a',amountP:1250,today:'2026-11-29',receipts:['a','b'].flatMap(memberId=>['2026-11-23','2026-11-24'].map(periodKey=>({memberId,periodKey,amountP:1250,verified:true,receiptId:memberId+periodKey})))};
test('fully funded exact roster and schedule',()=>{const v=assessPayout(base);assert.equal(v.eligible,true);assert.equal(v.expectedP,5000);assert.equal(v.verifiedP,5000);});
test('missing, duplicate, incorrect amount and unverified receipt rejected',()=>{for(const receipts of [base.receipts.slice(1),[...base.receipts,base.receipts[0]],base.receipts.map((r,i)=>i===0?{...r,amountP:1249}:r),base.receipts.map((r,i)=>i===0?{...r,verified:false}:r)])assert.equal(assessPayout({...base,receipts}).eligible,false);});
test('legacy roster mismatch and nonmember beneficiary rejected',()=>{assert.equal(assessPayout({...base,expectedMemberCount:3}).eligible,false);assert.equal(assessPayout({...base,beneficiary:'c'}).eligible,false);});
test('invalid, future, duplicate and nonconsecutive periods rejected',()=>{for(const periods of [['2026-11-23','2026-11-25'],['2026-11-23','2026-11-23'],['2026-11-30'],['2026-02-30']])assert.equal(assessPayout({...base,periods}).eligible,false);});
