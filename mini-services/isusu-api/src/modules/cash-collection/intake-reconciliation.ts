import {createHash} from 'node:crypto';
import {MAX_P} from '../wallets/individual-savings';
export function intakeDay(day:string,now=new Date()){if(!/^20\d{2}-\d{2}-\d{2}$/.test(day))throw Error('Invalid day');const start=new Date(day+'T00:00:00Z');if(!Number.isFinite(+start)||start.toISOString().slice(0,10)!==day||start>now)throw Error('Invalid day');return {start,end:new Date(+start+86400000)};}
type Evidence={id:string;reference:string;amountP:number;countedP:number|null;journalEntryNo:string|null;reviewedAt:Date|null;reviewedBy:string|null;branch:string};
export function intakeSnapshot(day:string,tellerId:string,branch:string,rows:Evidence[],now=new Date()){
 const {start,end}=intakeDay(day,now);if(rows.length>2000)throw Error('Complete intake exceeds supported limit');const seen=new Set<string>();let expectedP=0;
 const items=[...rows].sort((a,b)=>a.id.localeCompare(b.id)).map(r=>{if(!r.id||seen.has(r.id)||!r.journalEntryNo||!r.reference||r.branch!==branch||r.reviewedBy!==tellerId||!r.reviewedAt||r.reviewedAt<start||r.reviewedAt>=end||r.reviewedAt>now||!Number.isSafeInteger(r.amountP)||r.amountP<=0||r.countedP!==r.amountP)throw Error('Invalid receipt evidence');seen.add(r.id);expectedP+=r.amountP;if(expectedP>MAX_P)throw Error('Intake total exceeds supported limit');return [r.id,r.reference,r.amountP,r.journalEntryNo,r.reviewedAt.toISOString()];});
 return {day,tellerId,branch,expectedP,receiptCount:items.length,snapshotHash:createHash('sha256').update(JSON.stringify(['intake-reconciliation-v1',day,tellerId,branch,items])).digest('hex')};
}
export function intakeVariance(expectedP:number,countedP:number){if(!Number.isSafeInteger(expectedP)||expectedP<=0||expectedP>MAX_P||!Number.isSafeInteger(countedP)||countedP<0||countedP>MAX_P)throw Error('Invalid intake count');return countedP-expectedP;}
