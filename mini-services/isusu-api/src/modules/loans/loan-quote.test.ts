import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quoteLoan, dueDate } from './loan-quote';
test('fees, principal, interest and net are distinct',()=>{const q=quoteLoan(10000,5,2,10,'days');assert.equal(q.netP,9800);assert.equal(q.totalDueP,10500);assert.equal(q.feeP,200);assert.equal(q.interestP,500);});
test('installment allocation conserves every pesewa',()=>{for(const p of [501,50000,123457,5000000])for(const n of [1,3,7,12,30]){const q=quoteLoan(p,7.25,1.5,n,'days');assert.equal(q.installments.reduce((s,r)=>s+r.principalP,0),p);assert.equal(q.installments.reduce((s,r)=>s+r.interestP,0),q.interestP);assert.equal(q.installments.reduce((s,r)=>s+r.amountP,0),q.totalDueP);}});
test('invalid money and term rejected',()=>{assert.throws(()=>quoteLoan(1.5,5,0,3,'months'));assert.throws(()=>quoteLoan(10000,5,0,1.5,'months'));assert.throws(()=>quoteLoan(10000,5,100,3,'months'));assert.throws(()=>quoteLoan(10000,5.001,0,3,'months'));});
test('month-end and daily maturity use original anchor',()=>{const start=new Date('2026-01-31T12:00:00Z');assert.equal(dueDate(start,1,'months'),'2026-02-28');assert.equal(dueDate(start,2,'months'),'2026-03-31');assert.equal(dueDate(start,7,'days'),'2026-02-07');assert.equal(dueDate(start,2,'weeks'),'2026-02-14');});
import { allocatePayment, allocationAt } from './loan-quote';
test('repayment allocations conserve principal and interest across arbitrary partial payments',()=>{
 const q=quoteLoan(50000,5,0,3,'months'); let paid=0,p=0,i=0;
 for(const amount of [1,17000,1000,34499]){const a=allocatePayment(q,paid,amount); assert.equal(a.principalP+a.interestP,amount); paid+=amount;p+=a.principalP;i+=a.interestP;}
 assert.equal(p,q.principalP);assert.equal(i,q.interestP);assert.equal(allocationAt(q,paid).completed,3);
 assert.throws(()=>allocatePayment(q,paid,1));assert.throws(()=>allocatePayment(q,0,0));
});
