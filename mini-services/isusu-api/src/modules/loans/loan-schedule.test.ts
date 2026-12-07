import {test} from 'node:test';import assert from 'node:assert/strict';import {quoteLoan} from './loan-quote';import {loanSchedule} from './loan-schedule';
const q=quoteLoan(50000,5,0,3,'months'), start=new Date('2026-01-31T12:00:00Z');
test('due today is not overdue; next day is one day late',()=>{const on=loanSchedule(q,start,0,new Date('2026-02-28T23:59:59Z'));assert.equal(on.arrearsP,0);const late=loanSchedule(q,start,0,new Date('2026-03-01T00:00:00Z'));assert.equal(late.arrearsP,17499);assert.equal(late.daysPastDue,1);});
test('partial payments preserve exact principal interest and remaining arrears',()=>{const s=loanSchedule(q,start,17001,new Date('2026-03-01T00:00:00Z'));assert.equal(s.arrearsP,498);assert.equal(s.remainingP,35499);assert.equal(s.principalOutstandingP,33334);assert.equal(s.interestOutstandingP,2165);assert.equal(s.nextDueP,498);});
test('paid loans have no arrears or next installment',()=>{const s=loanSchedule(q,start,52500,new Date('2026-05-01'));assert.equal(s.arrearsP,0);assert.equal(s.nextDueDate,null);assert.equal(s.remainingP,0);assert.ok(s.installments.every(r=>r.status==='paid'));});
test('inconsistent snapshots rejected rather than producing guessed balances',()=>{assert.throws(()=>loanSchedule({...q,totalDueP:52501},start,0,new Date('2026-03-01')));assert.throws(()=>loanSchedule(q,start,52501,new Date('2026-03-01')));});

import {allocatePayment,validateLoanQuote,dueDate} from './loan-quote';
test('stored quote cannot change fee, net principal, storage bounds or allocation order while retaining balanced totals',()=>{
 const rearranged={...q,installments:q.installments.map(r=>({...r}))};
 rearranged.installments[0].principalP++;rearranged.installments[0].amountP++;
 rearranged.installments[1].principalP--;rearranged.installments[1].amountP--;
 for(const invalid of [rearranged,{...q,feeP:-1},{...q,netP:q.netP-1},{...q,totalDueP:2147483648},{...q,installments:Array(q.term)}]){
  assert.throws(()=>validateLoanQuote(invalid));
  assert.throws(()=>loanSchedule(invalid,start,0,new Date('2026-03-01')));
  assert.throws(()=>allocatePayment(invalid,0,1));
 }
 validateLoanQuote(q);
});
test('maturity calculation rejects invalid dates periods and frequency',()=>{
 for(const periods of [-1,1.5,367,NaN])assert.throws(()=>dueDate(start,periods,'months'));
 assert.throws(()=>dueDate(start,1,'invalid' as never));
 assert.throws(()=>dueDate(new Date(NaN),1,'months'));
});
