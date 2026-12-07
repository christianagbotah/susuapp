type Row={reference:string;userId:string;provider:string;mode:string;direction:string;purpose:string;status:string;amountP:number;feeP:number;totalP:number;currency:string;createdAt:Date;settledAt:Date|null;walletId:string|null;settlement:{userId:string;walletId:string;amountP:number;feeP:number;totalP:number;txnReference:string}|null};
const states=['pending','processing','success','failed','cancelled','expired','review'];
export function recordedWalletPayments(rows:Row[],owner:string,asOf:Date,limit:number){
 if(!owner||!Number.isFinite(+asOf)||!Number.isInteger(limit)||limit<1||limit>100||rows.length>limit+1)throw Error('Invalid recorded payment snapshot');
 const seen=new Set<string>();const records=rows.slice(0,limit).map(r=>{
  if(r.userId!==owner||r.purpose!=='wallet_deposit'||r.direction!=='collection'||!r.walletId||!['hubtel','paystack'].includes(r.provider)||!['sandbox','live'].includes(r.mode)||!states.includes(r.status)||!Number.isSafeInteger(r.amountP)||r.amountP<=0||r.amountP>2147483647||r.feeP!==0||r.totalP!==r.amountP||r.currency!=='GHS'||!(/^[A-Z0-9-]{8,48}$/).test(r.reference)||seen.has(r.reference)||!Number.isFinite(+r.createdAt)||+r.createdAt>+asOf)throw Error('Invalid recorded payment');
  seen.add(r.reference);
  const s=r.settlement;
  if(r.status==='success'){
   if(!s||!r.settledAt||!Number.isFinite(+r.settledAt)||+r.settledAt<+r.createdAt||+r.settledAt>+asOf||s.userId!==owner||s.walletId!==r.walletId||s.amountP!==r.amountP||s.feeP!==r.feeP||s.totalP!==r.totalP||typeof s.txnReference!=='string'||!s.txnReference.trim())throw Error('Payment settlement evidence incomplete');
  }else if(s||r.settledAt)throw Error('Contradictory recorded payment');
  return {reference:r.reference,userId:r.userId,provider:r.provider,mode:r.mode,status:r.status,amountP:r.amountP,feeP:r.feeP,totalP:r.totalP,currency:r.currency,createdAt:r.createdAt.toISOString(),settledAt:r.settledAt?.toISOString()??null,txnReference:s?.txnReference??null};
 });
 return {scope:'customer_recorded_wallet_payment_history_only',authorization:'not_authorized',asOf:asOf.toISOString(),limit,hasMore:rows.length>limit,rows:records};
}
