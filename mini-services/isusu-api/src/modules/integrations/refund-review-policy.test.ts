import test from 'node:test';
import assert from 'node:assert/strict';
import {refundCapacity} from './refund-review-policy';
test('full and partial review amounts are bounded by original settlement',()=>{assert.equal(refundCapacity(1000,[],1000).remainingP,0);assert.equal(refundCapacity(1000,[{amountP:400,status:'reviewed'},{amountP:200,status:'pending'}],400).remainingP,0);assert.throws(()=>refundCapacity(1000,[{amountP:600,status:'pending'}],401));});
test('rejected proposal releases review capacity, malformed evidence fails closed',()=>{assert.equal(refundCapacity(1000,[{amountP:900,status:'rejected'}],1000).remainingP,0);for(const amount of [0,-1,1.5,2147483648])assert.throws(()=>refundCapacity(1000,[],amount));assert.throws(()=>refundCapacity(1000,[{amountP:100,status:'paid'}],100));});
