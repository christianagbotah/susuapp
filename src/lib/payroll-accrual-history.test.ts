import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAccrualHistory,type AccrualRecord} from './payroll-accrual-history';
const pending:AccrualRecord={id:'p',runId:'r',period:'2026-11',revision:1,totalP:628500,status:'pending',preparedBy:'maker',note:'Synthetic accrual',reviewedBy:null,reviewedAt:null,reviewNote:null,journalEntryNo:null,createdAt:'2026-12-03T00:00:00Z'};
const posted:AccrualRecord={...pending,status:'posted',reviewedBy:'checker',reviewedAt:'2026-12-03T01:00:00Z',reviewNote:'Synthetic review',journalEntryNo:'JV-1'};
const envelope=(records:unknown[])=>({scope:'synthetic_payroll_accrual_only',enabled:false,settlement:'not_authorized',records});
test('empty and exact accrual history never imply salary settlement',()=>{
 assert.deepEqual(parseAccrualHistory(envelope([]),'r').records,[]);
 assert.equal(parseAccrualHistory(envelope([posted]),'r').settlement,'not_authorized');
});
test('foreign, duplicate, malformed, self-reviewed and conflicting records fail closed',()=>{
 for(const records of [[{...posted,runId:'other'}],[{...posted,reviewedBy:'maker'}],[{...posted,journalEntryNo:null}],[{...pending,journalEntryNo:'JV-1'}],[posted,posted],[posted,{...pending,id:'p2',revision:2}],[{...posted,totalP:NaN}],[{...posted,status:'paid'}]])assert.throws(()=>parseAccrualHistory(envelope(records),'r'));
 assert.throws(()=>parseAccrualHistory({...envelope([posted]),settlement:'paid'},'r'));
});
