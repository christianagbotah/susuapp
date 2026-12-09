import test from 'node:test';import assert from 'node:assert/strict';import {validateCorrections,confirmCorrection,type CorrectionReport,type CorrectionRow} from './manual-correction';
const row:CorrectionRow={id:'c',entryNo:'JV-fixture',requestId:'fixture-key',revision:1,snapshotJson:JSON.stringify({entryId:'original',entryNo:'JV-fixture',date:'2026-12-01T00:00:00Z',memo:'Synthetic',source:'manual',postedBy:'Maker',postedByUserId:'m',lines:[{id:'a',account:'1050 Fixed Assets — Equipment',debitP:1234,creditP:0,memo:null},{id:'b',account:'3010 Retained Earnings',debitP:0,creditP:1234,memo:null}]}),snapshotHash:'a'.repeat(64),catalogReviewId:'chart',preparedBy:'m',preparationNote:'Fixture proposal',status:'draft',reviewedBy:null,reviewedAt:null,reviewNote:null,postedEntryNo:null,createdAt:'2026-12-01T00:01:00Z'};
const report:CorrectionReport={scope:'manual_non_control_reversal',authorization:'not_authorized',postingEnabled:false,rows:[row]};
test('correction records require exact original evidence and independent terminal decision',()=>{
 assert.equal(validateCorrections(report).rows.length,1);
 for(const patch of [{status:'posted' as const},{snapshotJson:'{}'},{snapshotJson:row.snapshotJson.replace('1050 Fixed Assets — Equipment','2030 Member Wallet Liability')}])assert.throws(()=>validateCorrections({...report,rows:[{...row,...patch}]}));
 assert.throws(()=>validateCorrections({...report,rows:[row,{...row,id:'duplicate',requestId:'other',revision:2}]}));
 const posted:CorrectionRow={...row,status:'posted',reviewedBy:'a',reviewedAt:'2026-12-01T00:02:00Z',reviewNote:'Independent fixture decision',postedEntryNo:'JV-R-JV-fixture'};
 assert.equal(validateCorrections({...report,rows:[posted]}).rows[0].status,'posted');
 assert.throws(()=>validateCorrections({...report,rows:[{...posted,reviewedBy:'m'}]}));
});
test('exact server readback is required for both preparation and final decision',()=>{
 const outcome={scope:report.scope,authorization:report.authorization,record:row};
 assert.equal(confirmCorrection(report,{kind:'prepare',entryNo:row.entryNo,requestId:row.requestId,note:row.preparationNote},outcome).id,row.id);
 assert.throws(()=>confirmCorrection(report,{kind:'prepare',entryNo:row.entryNo,requestId:'other',note:row.preparationNote},outcome));
 assert.throws(()=>confirmCorrection({...report,rows:[]},{kind:'prepare',entryNo:row.entryNo,requestId:row.requestId,note:row.preparationNote},outcome));
 assert.throws(()=>confirmCorrection(report,{kind:'decision',id:row.id,decision:'post',note:'Fixture'},outcome));
});
