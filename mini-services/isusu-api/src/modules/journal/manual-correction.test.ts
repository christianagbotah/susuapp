import test from 'node:test';import assert from 'node:assert/strict';
import {manualCorrectionSource} from './manual-correction';
import type {CloseEntry} from './period-close';
const now=new Date('2026-12-09T00:00:00Z');
const e:CloseEntry={id:'original',entryNo:'JV-fixture',date:new Date('2026-11-30T00:00:00Z'),memo:'Equipment correction',source:'manual',postedBy:'Maker',postedByUserId:'maker',lines:[{id:'a',account:'1050 Fixed Assets — Equipment',debitP:1234,creditP:0,memo:null},{id:'b',account:'3010 Retained Earnings',debitP:0,creditP:1234,memo:'fixture'}]};
test('correction mirrors exact integer source and binds immutable identities',()=>{const s=manualCorrectionSource(e,now);assert.equal(s.mirror[0].credit,12.34);assert.equal(s.mirror[1].debit,12.34);assert.equal(manualCorrectionSource({...e,lines:[...e.lines].reverse()},now).snapshotHash,s.snapshotHash);assert.notEqual(manualCorrectionSource({...e,memo:'changed'},now).snapshotHash,s.snapshotHash);});
test('operational, control account, unbalanced, noncanonical, future, unaudited identity and duplicate line evidence refused',()=>{
 for(const source of ['loan_disbursement','susu_contribution','reversal:JV-old',null])assert.throws(()=>manualCorrectionSource({...e,source},now));
 for(const account of ['1010 Cash on Hand — Teller Chest','2030 Member Wallet Liability','1040 Loan Portfolio','1050 Equipment','2040 Net salaries payable'])assert.throws(()=>manualCorrectionSource({...e,lines:[{...e.lines[0],account},e.lines[1]]},now));
 assert.throws(()=>manualCorrectionSource({...e,lines:[e.lines[0],{...e.lines[1],creditP:1233}]},now));
 assert.throws(()=>manualCorrectionSource({...e,lines:[e.lines[0],{...e.lines[1],id:'a'}]},now));
 assert.throws(()=>manualCorrectionSource({...e,date:new Date(+now+1)},now));assert.throws(()=>manualCorrectionSource({...e,postedByUserId:null},now));
});
