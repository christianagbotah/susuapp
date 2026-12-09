import test from 'node:test';import assert from 'node:assert/strict';import {validateWithdrawals,confirmWithdrawal,type WithdrawalReport,type WithdrawalRow} from './withdrawal-review';
const row:WithdrawalRow={id:'r',requestId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',userId:'customer',channel:'momo',amountP:100,status:'pending',createdAt:'2026-12-01T00:00:00Z',reviewedAt:null,reviewNote:null};
const report:WithdrawalReport={scope:'wallet_withdrawal_review_only',authorization:'not_authorized',rows:[row]};
test('withdrawal history is owner-bound and does not accept duplicate or invalid pending terms',()=>{
 assert.equal(validateWithdrawals(report,'customer'),report);assert.throws(()=>validateWithdrawals(report,'other'));
 assert.throws(()=>validateWithdrawals({...report,rows:[row,{...row,id:'other',requestId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}]}));
 for(const patch of [{amountP:0},{amountP:100.5},{status:'reviewed' as const},{reviewNote:'Unexpected'}])assert.throws(()=>validateWithdrawals({...report,rows:[{...row,...patch}]}));
});
test('request and decision require exact server-recorded readback',()=>{
 const outcome={scope:report.scope,authorization:report.authorization,record:row};
 const a={kind:'prepare' as const,requestId:row.requestId,amountP:100,channel:'momo' as const};
 assert.equal(confirmWithdrawal(report,a,outcome),row);assert.throws(()=>confirmWithdrawal(report,{...a,amountP:101},outcome));
 assert.throws(()=>confirmWithdrawal({...report,rows:[]},a,outcome));
 const final:WithdrawalRow={...row,status:'reviewed',reviewedAt:'2026-12-01T00:01:00Z',reviewNote:'Independent review'};
 const f={...report,rows:[final]};assert.equal(validateWithdrawals(f,'customer'),f);
 assert.equal(confirmWithdrawal(f,{kind:'decision',id:row.id,decision:'reviewed',note:'Independent review'},{...outcome,record:final}),final);
 assert.throws(()=>confirmWithdrawal(f,{kind:'decision',id:row.id,decision:'reviewed',note:'Other note'},{...outcome,record:final}));
});
