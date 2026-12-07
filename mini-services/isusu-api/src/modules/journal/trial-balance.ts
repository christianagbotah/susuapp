// Exact stored-account arithmetic, not an approved chart or financial statement.
export const MAX_REPORT_ENTRIES=20000;
export const REPORT_BATCH_SIZE=250;
export type JournalEvidence={id:string;date:Date;lines:{account:string;debitP:number;creditP:number}[]};
export function reportPeriod(from:unknown,to:unknown){
 const parse=(v:unknown)=>{if(typeof v!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v))throw Error('Use valid YYYY-MM-DD dates');const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)throw Error('Invalid date');return d;};
 const start=parse(from),last=parse(to);if(last<start||+last-+start>366*86400000)throw Error('Choose a period of at most 367 days');return {start,end:new Date(+last+86400000)};
}
export function trialBalanceAccumulator(start:Date,end:Date){
 const rows=new Map<string,{account:string;openingP:number;debitP:number;creditP:number;closingP:number}>();const seen=new Set<string>();let periodEntries=0;
 const safe=(n:number)=>{if(!Number.isSafeInteger(n))throw Error('Arithmetic limit exceeded');return n;};
 function add(entries:JournalEvidence[]){
 if(entries.length+seen.size>MAX_REPORT_ENTRIES)throw Error('Report exceeds supported complete-history limit');
 for(const e of entries){if(!e.id||seen.has(e.id)||!Number.isFinite(+e.date)||e.date>=end||e.lines.length<2||e.lines.length>100)throw Error('Invalid journal evidence');seen.add(e.id);let dr=0,cr=0;const opening=e.date<start;if(!opening)periodEntries++;
  for(const l of e.lines){if(typeof l.account!=='string'||!l.account.trim()||l.account.length>200||![l.debitP,l.creditP].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647)||(l.debitP>0)===(l.creditP>0))throw Error('Invalid journal line');dr=safe(dr+l.debitP);cr=safe(cr+l.creditP);const r=rows.get(l.account)??{account:l.account,openingP:0,debitP:0,creditP:0,closingP:0};if(opening)r.openingP=safe(r.openingP+l.debitP-l.creditP);else{r.debitP=safe(r.debitP+l.debitP);r.creditP=safe(r.creditP+l.creditP);}rows.set(l.account,r);if(rows.size>2000)throw Error('Account inventory exceeds report limit');}
  if(dr!==cr||dr===0)throw Error('Unbalanced journal evidence');
 }
 }
 function finish(){
 const accounts=[...rows.values()].map(r=>({...r,closingP:safe(r.openingP+r.debitP-r.creditP)})).sort((a,b)=>a.account<b.account?-1:a.account>b.account?1:0);
 if(accounts.length>2000)throw Error('Account inventory exceeds report limit');
 const totals=accounts.reduce((t,r)=>({openingDebitP:safe(t.openingDebitP+Math.max(0,r.openingP)),openingCreditP:safe(t.openingCreditP+Math.max(0,-r.openingP)),debitP:safe(t.debitP+r.debitP),creditP:safe(t.creditP+r.creditP),closingDebitP:safe(t.closingDebitP+Math.max(0,r.closingP)),closingCreditP:safe(t.closingCreditP+Math.max(0,-r.closingP))}),{openingDebitP:0,openingCreditP:0,debitP:0,creditP:0,closingDebitP:0,closingCreditP:0});
 if(totals.openingDebitP!==totals.openingCreditP||totals.debitP!==totals.creditP||totals.closingDebitP!==totals.closingCreditP)throw Error('Unbalanced aggregate evidence');
 return {status:'recorded_journal_arithmetic_only',authorization:'not_authorized',from:start.toISOString().slice(0,10),to:new Date(+end-86400000).toISOString().slice(0,10),entryCount:seen.size,periodEntries,accounts,totals,limitations:['Exact stored account labels; no unapproved alias merging.','Opening amounts are net recorded movements before the period, not independently verified opening balances.','Reversals and original entries are both included. Balanced arithmetic is not financial reconciliation or an approved trial balance.']};
 }
 return {add,finish};
}
export function journalTrialBalance(entries:JournalEvidence[],start:Date,end:Date){const report=trialBalanceAccumulator(start,end);report.add(entries);return report.finish();}
/** Caller must supply a single stable database snapshot for count and every page. */
export async function scanJournalTrialBalance(expected:number,readPage:(after:string|undefined,size:number)=>Promise<JournalEvidence[]>,start:Date,end:Date){
 if(!Number.isSafeInteger(expected)||expected<0||expected>MAX_REPORT_ENTRIES)throw Error('Report exceeds supported complete-history limit');
 const report=trialBalanceAccumulator(start,end);let after:string|undefined,read=0;
 while(read<expected){const size=Math.min(REPORT_BATCH_SIZE,expected-read);const page=await readPage(after,size);if(page.length!==size)throw Error('Incomplete journal snapshot');report.add(page);after=page[page.length-1].id;read+=page.length;}
 if((await readPage(after,1)).length!==0)throw Error('Journal snapshot count changed');
 return report.finish();
}
