import {createHash} from 'node:crypto';
import {trialBalanceAccumulator, type JournalEvidence} from './trial-balance';
export const MAX_CLOSE_ENTRIES=5000;
export type CloseEntry=JournalEvidence&{entryNo:string;memo:string;source:string|null;postedBy:string;postedByUserId:string|null;lines:{id:string;account:string;debitP:number;creditP:number;memo:string|null}[]};
export function completedPeriod(period:unknown,now=new Date()){
 if(typeof period!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period)||!Number.isFinite(+now))throw Error('Invalid month');
 const start=new Date(period+'-01T00:00:00Z'),cutoff=new Date(start);cutoff.setUTCMonth(cutoff.getUTCMonth()+1);
 if(cutoff>now)throw Error('Only completed months may be closed');return {start,cutoff};
}
export function closeFingerprint(period:string,entries:CloseEntry[],now=new Date()){
 const {start,cutoff}=completedPeriod(period,now);
 if(entries.length>MAX_CLOSE_ENTRIES)throw Error('Complete history exceeds supported limit');
 const accumulator=trialBalanceAccumulator(start,cutoff);accumulator.add(entries);const report=accumulator.finish();
 const hash=createHash('sha256').update(JSON.stringify(['isusu-period-close-v1',period,cutoff.toISOString()]));
 for(const e of [...entries].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
  const lines=[...e.lines].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  if(lines.some(l=>!l.id)||new Set(lines.map(l=>l.id)).size!==lines.length)throw Error('Invalid line identity');
  hash.update(JSON.stringify([e.id,e.entryNo,e.date.toISOString(),e.memo,e.source,e.postedBy,e.postedByUserId,lines.map(l=>[l.id,l.account,l.debitP,l.creditP,l.memo])]));
 }
 return {snapshotHash:hash.digest('hex'),entryCount:report.entryCount,cutoff,totals:report.totals};
}
export function postingPermitted(date:Date,closedCutoff:Date|null){return Number.isFinite(+date)&&(closedCutoff===null||Number.isFinite(+closedCutoff)&&date>=closedCutoff);}
