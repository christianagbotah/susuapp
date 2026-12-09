export type WithdrawalRow={id:string;requestId:string;userId:string;channel:'momo'|'bank';amountP:number;status:'pending'|'reviewed'|'rejected';createdAt:string;reviewedAt:string|null;reviewNote:string|null};
export type WithdrawalReport={scope:'wallet_withdrawal_review_only';authorization:'not_authorized';rows:WithdrawalRow[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text=(x:unknown,max=200):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
export function validateWithdrawals(r:WithdrawalReport,owner?:string){
 if(!r||r.scope!=='wallet_withdrawal_review_only'||r.authorization!=='not_authorized'||!Array.isArray(r.rows)||r.rows.length>200)throw Error('Invalid withdrawal review history');
 const ids=new Set<string>(),keys=new Set<string>(),pending=new Set<string>();
 for(const x of r.rows){
  if(!x||!text(x.id)||ids.has(x.id)||!text(x.userId)||owner!==undefined&&x.userId!==owner||!uuid.test(x.requestId)||keys.has(x.userId+':'+x.requestId)||!['momo','bank'].includes(x.channel)||!Number.isSafeInteger(x.amountP)||x.amountP<1||x.amountP>2147483647||!['pending','reviewed','rejected'].includes(x.status)||!Number.isFinite(Date.parse(x.createdAt)))throw Error('Invalid review record');
  if(x.status==='pending'){if(pending.has(x.userId)||x.reviewedAt!==null||x.reviewNote!==null)throw Error('Invalid pending review');pending.add(x.userId);}
  else if(!x.reviewedAt||!Number.isFinite(Date.parse(x.reviewedAt))||Date.parse(x.reviewedAt)<Date.parse(x.createdAt)||!text(x.reviewNote,500)||x.reviewNote.trim().length<5)throw Error('Invalid decision evidence');
  ids.add(x.id);keys.add(x.userId+':'+x.requestId);
 }
 return r;
}
export type WithdrawalAction={kind:'prepare';requestId:string;amountP:number;channel:'momo'|'bank'}|{kind:'decision';id:string;decision:'reviewed'|'rejected';note:string};
export function confirmWithdrawal(report:WithdrawalReport,a:WithdrawalAction,outcome:{scope:string;authorization:string;record:WithdrawalRow}){
 if(!outcome||outcome.scope!==report.scope||outcome.authorization!=='not_authorized'||!outcome.record)throw Error('Unconfirmed review');
 const row=report.rows.find(x=>x.id===outcome.record.id);
 if(!row||row.requestId!==outcome.record.requestId||row.userId!==outcome.record.userId||row.amountP!==outcome.record.amountP||row.channel!==outcome.record.channel||row.status!==outcome.record.status||row.reviewNote!==outcome.record.reviewNote)throw Error('Review readback mismatch');
 if(a.kind==='prepare'?(row.requestId!==a.requestId||row.amountP!==a.amountP||row.channel!==a.channel):(row.id!==a.id||row.status!==a.decision||row.reviewNote!==a.note))throw Error('Requested review terms mismatch');
 return row;
}
