/** Read-only history contract. Never infer settlement from an accrual entry. */
export type AccrualRecord={id:string;runId:string;period:string;revision:number;totalP:number;status:'pending'|'posted'|'rejected';preparedBy:string;note:string;reviewedBy:string|null;reviewedAt:string|null;reviewNote:string|null;journalEntryNo:string|null;createdAt:string};
export type AccrualHistory={scope:'synthetic_payroll_accrual_only';enabled:boolean;settlement:'not_authorized';records:AccrualRecord[]};
const text=(v:unknown,max=500):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max;
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export function parseAccrualHistory(value:unknown,runId:string):AccrualHistory{
 const v=value as AccrualHistory;
 if(!v||v.scope!=='synthetic_payroll_accrual_only'||typeof v.enabled!=='boolean'||v.settlement!=='not_authorized'||!Array.isArray(v.records)||v.records.length>100)throw Error('Unverified accrual history');
 const ids=new Set<string>(),revisions=new Set<number>(),journals=new Set<string>();
 let active=0;
 for(const r of v.records){
  if(!r||!text(r.id,200)||r.runId!==runId||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(r.period)||!Number.isSafeInteger(r.revision)||r.revision<1||!Number.isSafeInteger(r.totalP)||r.totalP<=0||r.totalP>2147483647||!text(r.preparedBy,200)||!text(r.note)||!date(r.createdAt)||ids.has(r.id)||revisions.has(r.revision))throw Error('Invalid posting identity');
  ids.add(r.id);revisions.add(r.revision);
  if(r.status==='pending'){
   active++;
   if(r.reviewedBy!==null||r.reviewedAt!==null||r.reviewNote!==null||r.journalEntryNo!==null)throw Error('Pending evidence mismatch');
  }else if(r.status==='posted'||r.status==='rejected'){
   if(!text(r.reviewedBy,200)||r.reviewedBy===r.preparedBy||!date(r.reviewedAt)||!text(r.reviewNote))throw Error('Independent review missing');
   if(r.status==='posted'){
    active++;
    if(!text(r.journalEntryNo,200)||journals.has(r.journalEntryNo))throw Error('Journal reference missing');
    journals.add(r.journalEntryNo);
   }else if(r.journalEntryNo!==null)throw Error('Rejected accrual has a journal');
  }else throw Error('Unknown accrual state');
 }
 if(active>1||new Set(v.records.map(r=>r.period)).size>1)throw Error('Ambiguous accrual history');
 return {...v,records:[...v.records].sort((a,b)=>b.revision-a.revision)};
}
