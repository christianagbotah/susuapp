export type CorrectionRow={id:string;entryNo:string;requestId:string;revision:number;snapshotJson:string;snapshotHash:string;catalogReviewId:string;preparedBy:string;preparationNote:string;status:'draft'|'posted'|'rejected';reviewedBy:string|null;reviewedAt:string|null;reviewNote:string|null;postedEntryNo:string|null;createdAt:string};
export type CorrectionReport={scope:'manual_non_control_reversal';authorization:'not_authorized';postingEnabled:boolean;rows:CorrectionRow[]};
const accounts=new Set(['1050 Fixed Assets — Equipment','3010 Retained Earnings']);
const ref=/^JV-[A-Za-z0-9-]{1,100}$/;
const text=(v:unknown,max=500):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export function correctionSnapshot(r:CorrectionRow){
 const s=JSON.parse(r.snapshotJson) as {entryId:string;entryNo:string;date:string;memo:string;source:string;postedBy:string;postedByUserId:string;lines:{id:string;account:string;debitP:number;creditP:number;memo:string|null}[]};
 if(!s||!text(s.entryId)||s.entryNo!==r.entryNo||s.source!=='manual'||!text(s.postedBy)||!text(s.postedByUserId)||typeof s.memo!=='string'||!Number.isFinite(Date.parse(s.date))||!Array.isArray(s.lines)||s.lines.length<2||s.lines.length>100)throw Error('Invalid original evidence');
 let dr=0,cr=0;const ids=new Set<string>();
 for(const l of s.lines){if(!l||!text(l.id)||ids.has(l.id)||!accounts.has(l.account)||![l.debitP,l.creditP].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=2147483647)||(l.debitP>0)===(l.creditP>0))throw Error('Invalid original lines');ids.add(l.id);dr+=l.debitP;cr+=l.creditP;}
 if(dr!==cr||dr<=0)throw Error('Unbalanced original');
 return s;
}
export function validateCorrections(r:CorrectionReport){
 if(!r||r.scope!=='manual_non_control_reversal'||r.authorization!=='not_authorized'||typeof r.postingEnabled!=='boolean'||!Array.isArray(r.rows)||r.rows.length>200)throw Error('Invalid correction history');
 const ids=new Set<string>(),keys=new Set<string>(),revisions=new Set<string>(),active=new Set<string>();
 for(const x of r.rows){
  if(!x||!text(x.id)||ids.has(x.id)||!ref.test(x.entryNo)||!text(x.requestId)||keys.has(x.requestId)||!Number.isSafeInteger(x.revision)||x.revision<1||revisions.has(x.entryNo+':'+x.revision)||!text(x.catalogReviewId)||!text(x.preparedBy)||!text(x.preparationNote)||x.preparationNote.trim().length<5||!['draft','posted','rejected'].includes(x.status)||!Number.isFinite(Date.parse(x.createdAt))||typeof x.snapshotJson!=='string'||x.snapshotJson.length>100000||!(/^[a-f0-9]{64}$/).test(x.snapshotHash))throw Error('Invalid correction record');
  if(x.status!=='rejected'){if(active.has(x.entryNo))throw Error('Duplicate active correction');active.add(x.entryNo);}
  if(x.status==='draft'?(x.reviewedBy!==null||x.reviewedAt!==null||x.reviewNote!==null||x.postedEntryNo!==null):(!text(x.reviewedBy)||x.reviewedBy===x.preparedBy||!x.reviewedAt||!Number.isFinite(Date.parse(x.reviewedAt))||Date.parse(x.reviewedAt)<Date.parse(x.createdAt)||!text(x.reviewNote)||x.reviewNote.trim().length<5||(x.status==='posted'?x.postedEntryNo!=='JV-R-'+x.entryNo:x.postedEntryNo!==null)))throw Error('Invalid correction decision');
  correctionSnapshot(x);ids.add(x.id);keys.add(x.requestId);revisions.add(x.entryNo+':'+x.revision);
 }
 return r;
}
export type CorrectionAction={kind:'prepare';entryNo:string;requestId:string;note:string}|{kind:'decision';id:string;decision:'post'|'rejected';note:string};
export function confirmCorrection(report:CorrectionReport,action:CorrectionAction,outcome:{scope:string;authorization:string;record:CorrectionRow}){
 if(!outcome||outcome.scope!==report.scope||outcome.authorization!=='not_authorized'||!outcome.record)throw Error('Unconfirmed correction');
 const row=report.rows.find(x=>x.id===outcome.record.id);
 if(!row||row.status!==outcome.record.status||row.snapshotHash!==outcome.record.snapshotHash||row.requestId!==outcome.record.requestId||row.postedEntryNo!==outcome.record.postedEntryNo)throw Error('Correction not confirmed by history');
 if(action.kind==='prepare'?(row.entryNo!==action.entryNo||row.requestId!==action.requestId||row.preparationNote!==action.note):(row.id!==action.id||row.status!==(action.decision==='post'?'posted':'rejected')||row.reviewNote!==action.note))throw Error('Correction terms mismatch');
 return row;
}
