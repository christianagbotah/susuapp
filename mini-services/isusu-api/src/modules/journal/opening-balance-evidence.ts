import {createHash} from 'node:crypto';
import {accountCatalog,catalogVersion} from './account-catalog';
import {journalTrialBalance,type JournalEvidence} from './trial-balance';
type Submitted={code:string;debitP:number;creditP:number;reference:string};
type CatalogReview={id:string;version:string;status:string;snapshotJson:string;snapshotHash:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export function openingDate(day:string,now=new Date()){
 if(!/^20\d{2}-(0[1-9]|1[0-2])-01$/.test(day))throw Error('First day of a month required');
 const date=new Date(day+'T00:00:00Z');if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==day||date>now)throw Error('Invalid opening date');return date;
}
export function reviewedCatalog(c:CatalogReview|null,now:Date){
 const json=JSON.stringify({version:catalogVersion,accounts:accountCatalog});
 if(!c||c.version!==catalogVersion||c.status!=='reviewed'||c.snapshotJson!==json||c.snapshotHash!==digest(json)||!c.reviewedBy||c.reviewedBy===c.preparedBy||!c.reviewedAt||c.reviewedAt>now||!c.reviewNote?.trim())throw Error('Independently reviewed current chart required');
 return c;
}
export function openingEvidence(day:string,rows:Submitted[],entries:JournalEvidence[],catalog:CatalogReview|null,now=new Date()){
 const start=openingDate(day,now),c=reviewedCatalog(catalog,now);
 if(rows.length!==accountCatalog.length)throw Error('Every current chart account must be represented, including zero balances');
 const map=new Map(rows.map(r=>[r.code,r]));if(map.size!==rows.length)throw Error('Duplicate account');
 const p=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
 const normalized=accountCatalog.map(a=>{const r=map.get(a.code);if(!r||!p(r.debitP)||!p(r.creditP)||(r.debitP>0&&r.creditP>0)||typeof r.reference!=='string'||r.reference.trim().length<3||r.reference.length>120)throw Error('Complete signed source evidence required');return {code:a.code,account:a.code+' '+a.name,type:a.type,debitP:r.debitP,creditP:r.creditP,reference:r.reference.trim()};});
 const debitP=normalized.reduce((s,r)=>s+r.debitP,0),creditP=normalized.reduce((s,r)=>s+r.creditP,0);
 if(debitP!==creditP)throw Error('Supplied opening trial balance is unbalanced');
 const recorded=journalTrialBalance(entries,new Date('1970-01-01T00:00:00Z'),start),known=new Set(normalized.map(r=>r.account)),byAccount=new Map(recorded.accounts.map(a=>[a.account,a.closingP]));
 const comparisons=normalized.map(r=>({...r,suppliedP:r.debitP-r.creditP,recordedP:byAccount.get(r.account)??0,differenceP:r.debitP-r.creditP-(byAccount.get(r.account)??0)}));
 if(comparisons.some(r=>!Number.isSafeInteger(r.differenceP)))throw Error('Arithmetic limit');
 const unresolved=recorded.accounts.filter(r=>!known.has(r.account)).map(r=>({account:r.account,recordedP:r.closingP}));
 const journalHash=digest(JSON.stringify([...entries].sort((a,b)=>a.id.localeCompare(b.id)).map(e=>[e.id,e.date.toISOString(),[...e.lines].map(l=>[l.account,l.debitP,l.creditP]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))])));
 return {status:'supplied_opening_evidence_only' as const,authorization:'not_authorized' as const,day,catalogReviewId:c.id,catalogHash:c.snapshotHash,journalHash,entryCount:recorded.entryCount,debitP,creditP,comparisons,unresolved,coverage:unresolved.length?'incomplete':comparisons.some(r=>r.differenceP!==0)?'difference':recorded.entryCount?'arithmetic_match':'empty',limitations:['Supplied references are not authenticated external statements or asset/liability confirmations.','Comparison uses recorded journal history strictly before the opening date. A match does not certify subledger completeness or external ownership.','No balancing plug, journal posting, historical rewrite or opening-balance certification is authorized.']};
}
