import {exactCedi} from './journal-report-export';
export type RecordedTransaction={id:string;userId:string;type:string;amountP:number;balanceAfterP:number;currency:'GHS';status:string;date:string;description:string;reference:string;category:string};
export type TransactionSnapshot={scope:'recent_recorded_transactions_only';asOf:string;limit:number;hasMore:boolean;rows:RecordedTransaction[]};
const minor=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
export function validateTransactionSnapshot(value:TransactionSnapshot,owner:string){
 const r=value;if(!r||r.scope!=='recent_recorded_transactions_only'||!owner||!Number.isFinite(Date.parse(r.asOf))||!Number.isSafeInteger(r.limit)||r.limit<1||r.limit>100||typeof r.hasMore!=='boolean'||!Array.isArray(r.rows)||r.rows.length>r.limit||r.hasMore&&r.rows.length!==r.limit)throw Error('Invalid recorded history');
 const ids=new Set<string>(),refs=new Set<string>();
 for(const row of r.rows){if(!row||row.userId!==owner||row.currency!=='GHS'||!minor(row.amountP)||!minor(row.balanceAfterP)||!Number.isFinite(Date.parse(row.date))||Date.parse(row.date)>Date.parse(r.asOf)||[row.id,row.reference,row.type,row.status].some(s=>typeof s!=='string'||!s.trim())||typeof row.description!=='string'||typeof row.category!=='string'||ids.has(row.id)||refs.has(row.reference))throw Error('Invalid or foreign transaction');ids.add(row.id);refs.add(row.reference);}
 return r;
}
const csvText=(s:string)=>'"'+(/^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';
export function recordedTransactionCsv(snapshot:TransactionSnapshot,owner:string,filtered:RecordedTransaction[]){
 const r=validateTransactionSnapshot(snapshot,owner);const allowed=new Map(r.rows.map(x=>[x.id,x]));if(!Array.isArray(filtered)||new Set(filtered.map(x=>x.id)).size!==filtered.length||filtered.some(x=>allowed.get(x.id)!==x))throw Error('Export rows outside snapshot');
 return '\uFEFF'+[['Recent recorded transaction history only — not a certified statement'],['Snapshot UTC',r.asOf,'Loaded rows',String(r.rows.length),'Older rows omitted',r.hasMore?'yes':'no'],['Date UTC','Type','Description','Category','Reference','Recorded status','Amount (cedi)','Recorded balance after (cedi)']].map(row=>row.map(csvText).join(',')).concat(filtered.map(x=>[...([x.date,x.type,x.description,x.category,x.reference,x.status].map(csvText)),exactCedi(x.amountP),exactCedi(x.balanceAfterP)].join(','))).join('\r\n')+'\r\n';
}
