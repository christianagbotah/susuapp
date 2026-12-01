import {trialBalanceAccumulator,type JournalEvidence} from './trial-balance';
export const MAX_LEDGER_ROWS=2000;
export type LedgerEvidence=JournalEvidence&{entryNo:string;source:string|null;memo:string};
/** Exact stored account, full balanced source entries, no alias inference or posting. */
export function accountLedger(account:string,entries:LedgerEvidence[],start:Date,end:Date){
 if(typeof account!=='string'||!account.trim()||account.length>200)throw Error('Invalid stored account');
 const aggregate=trialBalanceAccumulator(start,end);aggregate.add(entries);
 const report=aggregate.finish(),row=report.accounts.find(x=>x.account===account);
 const matches=entries.filter(e=>e.date>=start&&e.lines.some(l=>l.account===account)).sort((a,b)=>+a.date-+b.date||(a.id<b.id?-1:a.id>b.id?1:0));
 if(matches.length>MAX_LEDGER_ROWS)throw Error('Choose a shorter period');
 if(entries.some(e=>typeof e.entryNo!=='string'||!e.entryNo||e.entryNo.length>200||typeof e.memo!=='string'||e.memo.length>500||(e.source!==null&&(typeof e.source!=='string'||e.source.length>250))))throw Error('Invalid journal reference evidence');
 const safe=(n:number)=>{if(!Number.isSafeInteger(n))throw Error('Arithmetic limit');return n;};
 let running=row?.openingP??0,debits=0,credits=0;
 const movements=matches.map(e=>{const lines=e.lines.filter(l=>l.account===account),debitP=lines.reduce((t,l)=>safe(t+l.debitP),0),creditP=lines.reduce((t,l)=>safe(t+l.creditP),0);debits=safe(debits+debitP);credits=safe(credits+creditP);running=safe(running+debitP-creditP);return {entryNo:e.entryNo,date:e.date.toISOString(),source:e.source,memo:e.memo,debitP,creditP,runningP:running};});
 if(debits!==(row?.debitP??0)||credits!==(row?.creditP??0)||running!==(row?.closingP??0))throw Error('Unreconciled account movements');
 return {status:'recorded_account_ledger_only',authorization:'not_authorized',account,from:report.from,to:report.to,openingP:row?.openingP??0,debitP:debits,creditP:credits,closingP:running,entryCount:entries.length,movements,limitations:['Exact stored account label only; opening balance is recorded prior movement, not a certified opening balance.','Original and reversal entries are retained. Running balance is ordered by recorded timestamp and entry ID; no financial reconciliation or approval is inferred.']};
}
