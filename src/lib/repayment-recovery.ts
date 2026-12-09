/** Preserve existing per-amount request keys for safe upgrade of unresolved submissions. */
type Store=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
export type PendingRepayment={loanId:string;amountP:number;requestId:string;key:string;fullSettlement?:true};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function repaymentAmount(value:string):number|null{
 if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim()))return null;
 const p=Math.round(Number(value)*100);return Number.isSafeInteger(p)&&p>0&&p<=2147483647?p:null;
}
export function pendingRepayments(store:Store,loanId:string):PendingRepayment[]{
 const prefix='isusu-repayment:'+loanId+':',rows:PendingRepayment[]=[];
 for(let i=0;i<store.length;i++){const key=store.key(i);if(!key?.startsWith(prefix))continue;
  const suffix=key.slice(prefix.length),fullSettlement=suffix.endsWith(':full'),raw=fullSettlement?suffix.slice(0,-5):suffix,amountP=Number(raw),requestId=store.getItem(key);
  if(!/^\d+$/.test(raw)||String(amountP)!==raw||!Number.isSafeInteger(amountP)||amountP<=0||amountP>2147483647||!requestId||!uuid.test(requestId))throw Error('Unresolved repayment storage requires review');
  rows.push({loanId,amountP,requestId,key,...(fullSettlement?{fullSettlement:true as const}:{})});
 }
 return rows.sort((a,b)=>a.key.localeCompare(b.key));
}
export function prepareRepayment(store:Store,loanId:string,amountP:number,newId:()=>string,fullSettlement=false):PendingRepayment{
 if(!Number.isSafeInteger(amountP)||amountP<=0||amountP>2147483647)throw Error('Invalid amount');
 const pending=pendingRepayments(store,loanId);
 if(pending.length){if(pending.length!==1||pending[0].amountP!==amountP||!!pending[0].fullSettlement!==fullSettlement)throw Error('Resolve earlier repayment before changing amount');return pending[0];}
 const requestId=newId();if(!uuid.test(requestId))throw Error('Invalid request ID');
 const key='isusu-repayment:'+loanId+':'+amountP+(fullSettlement?':full':'');
 store.setItem(key,requestId);
 const saved=pendingRepayments(store,loanId);if(saved.length!==1||saved[0].requestId!==requestId)throw Error('Concurrent pending repayment');
 return saved[0];
}
export type RepaymentReceipt={id:string;loanId:string;requestId:string;amountP:number;principalP:number;interestP:number;remainingP:number;balanceAfterP:number;reference:string;journalEntryNo:string;createdAt:string};
export function confirmedReceipt(r:RepaymentReceipt,p:PendingRepayment){
 return !!r&&!!r.id&&r.loanId===p.loanId&&r.requestId===p.requestId&&r.amountP===p.amountP&&(!p.fullSettlement||r.remainingP===0)&&[r.amountP,r.principalP,r.interestP,r.remainingP,r.balanceAfterP].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647)&&r.principalP+r.interestP===r.amountP&&r.reference==='REPAY-'+p.loanId+'-'+p.requestId&&typeof r.journalEntryNo==='string'&&!!r.journalEntryNo&&typeof r.createdAt==='string'&&Number.isFinite(Date.parse(r.createdAt));
}
export function clearConfirmedRepayment(store:Store,p:PendingRepayment,r:RepaymentReceipt){
 if(!confirmedReceipt(r,p)||store.getItem(p.key)!==p.requestId)throw Error('Receipt or pending identity changed');
 store.removeItem(p.key);
}

export function verifiedPayoff(value:unknown,loanId:string):number{
 const r=value as {loanId:string;status:string;currency:string;remainingP:number;principalOutstandingP:number;interestOutstandingP:number;contractualPayoff:{status:string;authorization:string;amountP:number;principalP:number;interestP:number;rebateP:number;additionalFeeP:number}};
 const p=r?.contractualPayoff;
 if(!r||r.loanId!==loanId||r.status!=='available'||r.currency!=='GHS'||!p||p.status!=='contractual_balance_only'||p.authorization!=='not_authorized'||p.rebateP!==0||p.additionalFeeP!==0||![p.amountP,p.principalP,p.interestP].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647)||p.amountP<=0||p.amountP!==p.principalP+p.interestP||p.amountP!==r.remainingP||p.principalP!==r.principalOutstandingP||p.interestP!==r.interestOutstandingP)throw Error('Current contractual payoff unavailable');
 return p.amountP;
}

export type RepaymentReversalReceipt={id:string;loanId:string;receiptId:string;journalEntryNo:string;transactionRef:string;amountP:number;principalP:number;interestP:number;postedAt:string};
export function confirmedReversal(r:RepaymentReceipt,p:PendingRepayment,c:RepaymentReversalReceipt){return confirmedReceipt(r,p)&&!!c&&typeof c.id==='string'&&!!c.id&&c.loanId===p.loanId&&c.receiptId===r.id&&c.journalEntryNo==='JV-R-'+r.journalEntryNo&&c.transactionRef==='REV-'+r.reference&&c.amountP===r.amountP&&c.principalP===r.principalP&&c.interestP===r.interestP&&Number.isFinite(Date.parse(c.postedAt))&&Date.parse(c.postedAt)>Date.parse(r.createdAt);}
