import test from 'node:test';import assert from 'node:assert/strict';import {walletLiabilityComparison} from './wallet-liability';
const w={id:'w',userId:'u',type:'main',currency:'GHS',status:'frozen',balanceP:125,user:{role:'customer'}};const a=[{account:'2030 Member Wallet Liability',closingP:-125},{account:'2010 Member Savings Deposits (Susu)',closingP:-900}];
test('frozen balances remain liabilities; group savings not incorrectly compared',()=>{const r=walletLiabilityComparison([w,{...w,id:'s',type:'savings',balanceP:200}],a);assert.equal(r.coverage,'arithmetic_match');assert.equal(r.main.differenceP,0);assert.equal(r.savings.comparable,false);assert.equal(r.savings.combinedRecordedLiabilityP,900);assert.equal(r.authorization,'not_authorized');});
test('exact signed difference, unknown labels and ambiguous wallet inventory',()=>{assert.equal(walletLiabilityComparison([{...w,balanceP:150}],a).main.differenceP,25);assert.equal(walletLiabilityComparison([{...w,balanceP:150}],a).coverage,'difference');assert.equal(walletLiabilityComparison([w],[...a,{account:'2030 Wrong name',closingP:-1}]).coverage,'incomplete');assert.equal(walletLiabilityComparison([w,{...w,id:'w2'}],a).duplicateWalletPairs,1);assert.equal(walletLiabilityComparison([{...w,currency:'USD'}],a).invalidWalletCount,1);assert.equal(walletLiabilityComparison([w],[]).coverage,'incomplete');});

test('missing customer identity, malformed owner, duplicate ledger labels and over-limit evidence never certify',()=>{
 assert.equal(walletLiabilityComparison([{...w,userId:''}],a).coverage,'incomplete');
 assert.equal(walletLiabilityComparison([{...w,user:undefined as never}],a).coverage,'incomplete');
 assert.throws(()=>walletLiabilityComparison([w],[...a,a[0]]));
 assert.throws(()=>walletLiabilityComparison(Array(10001).fill(w),a));
 assert.throws(()=>walletLiabilityComparison([w],[{...a[0],closingP:NaN}]));
 assert.equal(walletLiabilityComparison([w],[{...a[0],closingP:125}]).coverage,'incomplete');
});
