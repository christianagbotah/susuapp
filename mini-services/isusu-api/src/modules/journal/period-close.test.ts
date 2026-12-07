import test from 'node:test';import assert from 'node:assert/strict';import {completedPeriod,closeFingerprint,postingPermitted,type CloseEntry} from './period-close';
const now=new Date('2026-12-01T00:00:00Z'),entry:CloseEntry={id:'x',entryNo:'JV-X',date:new Date('2026-11-30T23:59:59Z'),memo:'fixture',source:'manual',postedBy:'fixture',postedByUserId:'u',lines:[{id:'a',account:'1010 Cash',debitP:100,creditP:0,memo:null},{id:'b',account:'2010 Savings',debitP:0,creditP:100,memo:null}]};
test('only completed Ghana calendar months, exclusive cumulative cutoff and current corrections',()=>{const {cutoff}=completedPeriod('2026-11',now);assert.equal(cutoff.toISOString(),now.toISOString());assert.equal(postingPermitted(entry.date,cutoff),false);assert.equal(postingPermitted(now,cutoff),true);assert.equal(postingPermitted(new Date(NaN),null),false);assert.throws(()=>completedPeriod('2026-12',now));assert.throws(()=>completedPeriod('2026-13',now));});
test('fingerprint independent of row order but binds full journal identity, amounts and notes',()=>{const first=closeFingerprint('2026-11',[entry],now);assert.equal(first.entryCount,1);assert.equal(closeFingerprint('2026-11',[{...entry,lines:[...entry.lines].reverse()}],now).snapshotHash,first.snapshotHash);assert.notEqual(closeFingerprint('2026-11',[{...entry,memo:'changed'}],now).snapshotHash,first.snapshotHash);assert.notEqual(closeFingerprint('2026-11',[],now).snapshotHash,first.snapshotHash);assert.throws(()=>closeFingerprint('2026-11',[{...entry,lines:[entry.lines[0],{...entry.lines[1],creditP:99}]}],now));assert.throws(()=>closeFingerprint('2026-11',[{...entry,date:now}],now));});

import {normalizeJournalPosting} from './journal-posting';
const balanced=[{account:'1010 Cash',debit:12.34},{account:'2030 Wallet',credit:12.34}];
test('shared posting validates exact pesewa balances and one-sided journal lines',()=>{
 const r=normalizeJournalPosting('actor','memo','fixture',balanced);
 assert.equal(r.debitP,1234);assert.equal(r.creditP,1234);
 assert.deepEqual(r.lines.map(l=>[l.debitP,l.creditP]),[[1234,0],[0,1234]]);
 assert.equal(normalizeJournalPosting('actor','memo','fixture',[{account:'Cash',debit:21474836.47},{account:'Wallet',credit:21474836.47}]).debitP,2147483647);
});
test('shared posting rejects malformed, nonfinite, fractional, negative and overflowing input before storage',()=>{
 for(const amount of ['12.34',null,NaN,Infinity,-1,0,12.345,21474836.48]){
  assert.throws(()=>normalizeJournalPosting('actor','memo','fixture',[{account:'Cash',debit:amount},{account:'Wallet',credit:amount}]));
 }
 for(const lines of [null,[],Array(2),[null,balanced[1]],[{account:' ',debit:12.34},balanced[1]],[{...balanced[0],credit:1},balanced[1]],[balanced[0],{...balanced[1],credit:12.33}],[{...balanced[0],memo:123},balanced[1]]]){
  assert.throws(()=>normalizeJournalPosting('actor','memo','fixture',lines));
 }
 assert.throws(()=>normalizeJournalPosting('actor','memo',' fixture',balanced));
 assert.throws(()=>normalizeJournalPosting('','memo','fixture',balanced));
});
