export type RecordedWalletPayment={reference:string;userId:string;provider:'hubtel'|'paystack';mode:'sandbox'|'live';status:string;amountP:number;feeP:number;totalP:number;currency:'GHS';createdAt:string;settledAt:string|null;txnReference:string|null};
export type WalletPaymentSnapshot={scope:'customer_recorded_wallet_payment_history_only';authorization:'not_authorized';asOf:string;limit:number;hasMore:boolean;rows:RecordedWalletPayment[]};
export function validateWalletPaymentSnapshot(r:WalletPaymentSnapshot,owner:string){
 if(!r||r.scope!=='customer_recorded_wallet_payment_history_only'||r.authorization!=='not_authorized'||!owner||!Number.isFinite(Date.parse(r.asOf))||!Number.isInteger(r.limit)||r.limit<1||r.limit>100||typeof r.hasMore!=='boolean'||!Array.isArray(r.rows)||r.rows.length>r.limit||r.hasMore&&r.rows.length!==r.limit)throw Error('Invalid wallet payment history');
 const seen=new Set<string>();for(const x of r.rows){
  if(!x||x.userId!==owner||!['hubtel','paystack'].includes(x.provider)||!['sandbox','live'].includes(x.mode)||!['pending','processing','success','failed','cancelled','expired','review'].includes(x.status)||typeof x.reference!=='string'||!/^[A-Z0-9-]{8,48}$/.test(x.reference)||seen.has(x.reference)||x.currency!=='GHS'||!Number.isSafeInteger(x.amountP)||x.amountP<=0||x.amountP>2147483647||x.feeP!==0||x.totalP!==x.amountP||!Number.isFinite(Date.parse(x.createdAt))||Date.parse(x.createdAt)>Date.parse(r.asOf))throw Error('Invalid recorded wallet payment');
  seen.add(x.reference);
  if(x.status==='success'){if(typeof x.settledAt!=='string'||!Number.isFinite(Date.parse(x.settledAt))||Date.parse(x.settledAt)<Date.parse(x.createdAt)||Date.parse(x.settledAt)>Date.parse(r.asOf)||typeof x.txnReference!=='string'||!x.txnReference.trim())throw Error('Missing settlement link');}
  else if(x.settledAt!==null||x.txnReference!==null)throw Error('Contradictory payment record');
 }
 return r;
}
