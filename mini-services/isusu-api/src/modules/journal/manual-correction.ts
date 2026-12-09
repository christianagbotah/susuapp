import {createHash} from 'node:crypto';
import {accountCatalog} from './account-catalog';
import {journalTrialBalance} from './trial-balance';
import type {CloseEntry} from './period-close';
/** Restricted first correction class: non-cash, non-member, non-payroll and
 * non-loan balances. No provider, wallet, cash, or operational domain reversal. */
const eligible=new Set(accountCatalog.filter(a=>['1050','3010'].includes(a.code)).map(a=>a.code+' '+a.name));
export function manualCorrectionSource(e:CloseEntry,now:Date){
 if(!e.id||!/^JV-[A-Za-z0-9-]{1,100}$/.test(e.entryNo)||e.source!=='manual'||!e.postedByUserId||!Number.isFinite(+e.date)||e.date>now||e.lines.some(l=>!eligible.has(l.account)))throw Error('Eligible non-control manual journal required');
 journalTrialBalance([e],new Date(0),new Date(+now+1));
 const lines=[...e.lines].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 if(lines.some(l=>!l.id)||new Set(lines.map(l=>l.id)).size!==lines.length)throw Error('Invalid journal line identity');
 const snapshotJson=JSON.stringify({entryId:e.id,entryNo:e.entryNo,date:e.date.toISOString(),memo:e.memo,source:e.source,postedBy:e.postedBy,postedByUserId:e.postedByUserId,lines:lines.map(l=>({id:l.id,account:l.account,debitP:l.debitP,creditP:l.creditP,memo:l.memo}))});
 return {snapshotJson,snapshotHash:createHash('sha256').update(snapshotJson).digest('hex'),mirror:lines.map(l=>({account:l.account,debit:l.creditP/100,credit:l.debitP/100,memo:l.memo??undefined}))};
}
