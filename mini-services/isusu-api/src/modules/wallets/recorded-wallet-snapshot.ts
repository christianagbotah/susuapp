type Wallet={id:string;userId:string;type:string;status:string;currency:string;balanceP:number;isDefault:boolean};
type Activity={id:string;userId:string;type:string;currency:string;amountP:number;balanceAfterP:number;status:string;date:Date;reference:string;description:string};
const minor=(x:number)=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647;
export function recordedWalletSnapshot(owner:string,asOf:Date,wallets:Wallet[],activity:Activity[]){
 if(!owner||!Number.isFinite(+asOf)||wallets.length>20||activity.length>11)throw Error('Incomplete wallet snapshot');
 const ids=new Set<string>();let totalP=0;
 for(const w of wallets){
  if(w.userId!==owner||!w.id||ids.has(w.id)||!['main','savings','susu','loan'].includes(w.type)||!['active','frozen','closed'].includes(w.status)||w.currency!=='GHS'||!minor(w.balanceP)||typeof w.isDefault!=='boolean')throw Error('Invalid or foreign wallet');
  ids.add(w.id);totalP+=w.balanceP;
 }
 if(!Number.isSafeInteger(totalP))throw Error('Wallet total overflow');
 if(wallets.filter(w=>w.type==='main').length>1)throw Error('Multiple main wallets require reconciliation');
 const refs=new Set<string>(),txnIds=new Set<string>();
 for(const t of activity){if(t.userId!==owner||!t.id||txnIds.has(t.id)||!t.reference||refs.has(t.reference)||!['deposit','withdrawal'].includes(t.type)||t.currency!=='GHS'||!minor(t.amountP)||!minor(t.balanceAfterP)||!['completed','pending','failed','reversed'].includes(t.status)||!Number.isFinite(+t.date)||+t.date>+asOf||typeof t.description!=='string')throw Error('Invalid wallet activity');refs.add(t.reference);txnIds.add(t.id);}
 return {scope:'customer_recorded_wallet_snapshot_only',owner,asOf:asOf.toISOString(),currency:'GHS',totalP,wallets,activity:activity.slice(0,10).map(t=>({...t,date:t.date.toISOString()})),hasMoreActivity:activity.length>10,externalPayments:'not_authorized'};
}
