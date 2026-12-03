/** Validate the shared journal boundary before any database write. All money
 * calculations below use integer pesewas. This does not authorize posting. */
const MAX_MINOR=2147483647;
const text=(value:unknown,max:number,required=true):value is string=>
 typeof value==='string'&&value.length<=max&&(!required||!!value.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
function minor(value:unknown):number{
 if(value===undefined)return 0;
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Error('Invalid journal amount');
 const scaled=value*100,rounded=Math.round(scaled);
 if(rounded>MAX_MINOR||Math.abs(scaled-rounded)>0.000001)throw Error('Journal amount must be precise to two decimals');
 return rounded;
}
export function normalizeJournalPosting(postedBy:unknown,memo:unknown,source:unknown,lines:unknown){
 if(!text(postedBy,200)||!text(memo,500)||!text(source,200)||source!==source.trim())
  throw Error('Invalid journal identity or memo');
 if(!Array.isArray(lines)||lines.length<2||lines.length>100)throw Error('Journal needs 2–100 lines');
 const normalized=Array.from(lines,l=>{
  if(!l||typeof l!=='object'||!text(l.account,200)||
     (l.memo!==undefined&&l.memo!==null&&!text(l.memo,500,false)))throw Error('Invalid journal line');
  const debitP=minor(l.debit),creditP=minor(l.credit);
  if((debitP>0)===(creditP>0))throw Error('Each journal line requires exactly one positive side');
  return {account:l.account.trim(),debitP,creditP,memo:l.memo??undefined} as {account:string;debitP:number;creditP:number;memo?:string};
 });
 const debitP=normalized.reduce((n,l)=>n+l.debitP,0),creditP=normalized.reduce((n,l)=>n+l.creditP,0);
 if(!Number.isSafeInteger(debitP)||!Number.isSafeInteger(creditP)||debitP<=0||debitP!==creditP)
  throw Error('Unbalanced journal entry');
 return {lines:normalized,debitP,creditP};
}
