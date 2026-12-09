/** Exact receipt-to-transaction-to-journal comparison, not an opening balance certification. */
export const SOURCES=['individual_savings_save','individual_savings_release','internal_wallet_transfer','cash_collection_accepted','loan_repayment'] as const;
const W='2030 Member Wallet Liability',S='2010 Member Savings Deposits (Susu)',C='1010 Cash on Hand — Teller Chest',L='1040 Loan Portfolio',I='4020 Loan Interest & Fee Income';
type Line={account:string;debitP:number;creditP:number;memo?:string|null};
type Journal={entryNo:string;source:string|null;postedByUserId:string|null;lines:Line[]};
type Transaction={reference:string;userId:string;type:string;amountP:number;currency:string;status:string;balanceAfterP:number};
type Base={reference:string;journalEntryNo:string|null;amountP:number};
type Savings=Base&{id?:string;userId:string;direction:string;mainBeforeP:number;mainAfterP:number;savingsBeforeP:number;savingsAfterP:number};
type Transfer=Base&{id?:string;senderId:string;recipientId:string;senderBeforeP:number;senderAfterP:number;recipientBeforeP:number;recipientAfterP:number};
type Cash=Base&{customerId:string;agentId:string;reviewedBy:string|null;countedP:number|null;state:string};
type Repayment=Base&{loan:{applicantId:string};principalP:number;interestP:number;balanceAfterP:number;remainingP:number};
export type SavingsCorrectionLink={id:string;originalReceiptId:string;reversalReceiptId:string|null;userId:string;reference:string;direction:string;amountP:number;preparedBy:string;reviewedBy:string|null;status:string;sourceMatched:boolean};
export type TransferCorrectionLink={id:string;originalReceiptId:string;reversalReceiptId:string|null;senderId:string;recipientId:string;reference:string;amountP:number;preparedBy:string;reviewedBy:string|null;status:string;sourceMatched:boolean};
export type Evidence={transferCorrections?:TransferCorrectionLink[];savings:Savings[];savingsCorrections?:SavingsCorrectionLink[];transfers:Transfer[];cash:Cash[];repayments:Repayment[];journals:Journal[];transactions:Transaction[]};
const p=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
const debit=(account:string,amountP:number):Line=>({account,debitP:amountP,creditP:0});
const credit=(account:string,amountP:number):Line=>({account,debitP:0,creditP:amountP});
const key=(l:Line)=>JSON.stringify([l.account,l.debitP,l.creditP]);
const sameLines=(a:Line[],b:Line[])=>a.length===b.length&&JSON.stringify(a.map(key).sort())===JSON.stringify(b.map(key).sort());
export function reconcileSources(e:Evidence){
 const issues:{kind:string;reference:string;code:string}[]=[];let issueCount=0;
 const issue=(kind:string,reference:string,code:string)=>{issueCount++;if(issues.length<200)issues.push({kind,reference,code});};
 const journals=new Map(e.journals.map(j=>[j.entryNo,j])),transactions=new Map(e.transactions.map(t=>[t.reference,t]));
 if(journals.size!==e.journals.length||transactions.size!==e.transactions.length)throw Error('Duplicate evidence identity');
 // A duplicate receipt identity can otherwise be counted twice (especially
 // unposted cash, whose journal/transaction may intentionally be absent).
 const receiptRefs=new Set<string>();
 for(const rows of [e.savings,e.transfers,e.cash,e.repayments]){
  for(const r of rows){
   if(typeof r.reference!=='string'||!r.reference.trim()||r.reference.length>200||receiptRefs.has(r.reference))
    throw Error('Duplicate or invalid receipt identity');
   receiptRefs.add(r.reference);
  }
 }
 for(const j of e.journals)if(typeof j.entryNo!=='string'||!j.entryNo.trim()||j.entryNo.length>200)throw Error('Invalid journal identity');
 for(const t of e.transactions)if(typeof t.reference!=='string'||!t.reference.trim()||t.reference.length>200)throw Error('Invalid transaction identity');
 const usedJ=new Set<string>(),usedT=new Set<string>();
 const counts={savings:{records:0,matched:0},transfers:{records:0,matched:0},cash:{records:0,matched:0},repayments:{records:0,matched:0}};
 let unpostedCash=0;
 function verify(kind:keyof typeof counts,r:Base,source:string,actor:string|null,lines:Line[],expected:{reference:string;userId:string;type:string;balanceAfterP?:number}[],valid:boolean){
  counts[kind].records++;const before=issueCount;
  if(!valid||!p(r.amountP)||r.amountP<=0)issue(kind,r.reference,'invalid_receipt');
  if(!r.journalEntryNo)issue(kind,r.reference,'missing_journal_reference');
  else{const j=journals.get(r.journalEntryNo);if(usedJ.has(r.journalEntryNo))issue(kind,r.reference,'journal_reused');usedJ.add(r.journalEntryNo);
   if(!j)issue(kind,r.reference,'missing_journal');
   else if(j.source!==source||j.postedByUserId!==actor||!sameLines(j.lines,lines))issue(kind,r.reference,'journal_mismatch');
  }
  for(const x of expected){if(usedT.has(x.reference))issue(kind,r.reference,'transaction_reused');usedT.add(x.reference);const t=transactions.get(x.reference);
   if(!t)issue(kind,r.reference,'missing_transaction');else if(t.userId!==x.userId||t.type!==x.type||t.amountP!==r.amountP||t.currency!=='GHS'||t.status!=='completed'||!p(t.balanceAfterP)||(x.balanceAfterP!==undefined&&x.balanceAfterP!==t.balanceAfterP))issue(kind,r.reference,'transaction_mismatch');}
  if(before===issueCount)counts[kind].matched++;
 }
 const correctionActors=new Map<string,string>(),bySavingsId=new Map(e.savings.filter(r=>!!r.id).map(r=>[r.id!,r]));
 const originals=new Map<string,number>(),mirrors=new Map<string,number>();
 for(const c of e.savingsCorrections??[]){originals.set(c.originalReceiptId,(originals.get(c.originalReceiptId)??0)+1);if(c.reversalReceiptId)mirrors.set(c.reversalReceiptId,(mirrors.get(c.reversalReceiptId)??0)+1);}
 for(const c of e.savingsCorrections??[]){
  const o=bySavingsId.get(c.originalReceiptId),m=c.reversalReceiptId?bySavingsId.get(c.reversalReceiptId):undefined;
  if(!o||!m||o.id===m.id||c.status!=='posted'||!c.sourceMatched||!c.preparedBy||!c.reviewedBy||c.reviewedBy===c.preparedBy||originals.get(c.originalReceiptId)!==1||mirrors.get(m.id!)!==1||mirrors.has(o.id!)||originals.has(m.id!)||o.reference!==c.reference||o.userId!==c.userId||m.userId!==c.userId||o.amountP!==c.amountP||m.amountP!==c.amountP||o.direction===m.direction||m.direction!==c.direction){issue('savings',c.reference,'invalid_savings_correction_link');continue;}
  correctionActors.set(m.id!,c.reviewedBy);
 }
 for(const r of e.savings){const save=r.direction==='save',source=save?'individual_savings_save':'individual_savings_release';verify('savings',r,source,correctionActors.get(r.id??'')??r.userId,[debit(save?W:S,r.amountP),credit(save?S:W,r.amountP)],[{reference:r.reference,userId:r.userId,type:source,balanceAfterP:r.mainAfterP}],['save','release'].includes(r.direction)&&[r.mainBeforeP,r.mainAfterP,r.savingsBeforeP,r.savingsAfterP].every(p)&&r.mainAfterP-r.mainBeforeP===(save?-r.amountP:r.amountP)&&r.savingsAfterP-r.savingsBeforeP===(save?r.amountP:-r.amountP));}
 const transferActors=new Map<string,string>(),byTransferId=new Map(e.transfers.filter(r=>!!r.id).map(r=>[r.id!,r]));
 const originalTransfers=new Map<string,number>(),mirrorTransfers=new Map<string,number>();
 for(const c of e.transferCorrections??[]){originalTransfers.set(c.originalReceiptId,(originalTransfers.get(c.originalReceiptId)??0)+1);if(c.reversalReceiptId)mirrorTransfers.set(c.reversalReceiptId,(mirrorTransfers.get(c.reversalReceiptId)??0)+1);}
 for(const c of e.transferCorrections??[]){
  const o=byTransferId.get(c.originalReceiptId),m=c.reversalReceiptId?byTransferId.get(c.reversalReceiptId):undefined;
  if(!o||!m||o.id===m.id||c.status!=='posted'||!c.sourceMatched||!c.preparedBy||!c.reviewedBy||c.reviewedBy===c.preparedBy||originalTransfers.get(c.originalReceiptId)!==1||mirrorTransfers.get(m.id!)!==1||mirrorTransfers.has(o.id!)||originalTransfers.has(m.id!)||o.reference!==c.reference||o.senderId!==c.senderId||o.recipientId!==c.recipientId||m.senderId!==o.recipientId||m.recipientId!==o.senderId||o.senderId===o.recipientId||o.amountP!==c.amountP||m.amountP!==c.amountP){issue('transfers',c.reference,'invalid_transfer_correction_link');continue;}
  transferActors.set(m.id!,c.reviewedBy);
 }
 for(const r of e.transfers)verify('transfers',r,'internal_wallet_transfer',transferActors.get(r.id??'')??r.senderId,[debit(W,r.amountP),credit(W,r.amountP)],[{reference:r.reference,userId:r.senderId,type:'transfer',balanceAfterP:r.senderAfterP},{reference:r.reference+'-C',userId:r.recipientId,type:'internal_transfer_received',balanceAfterP:r.recipientAfterP}],r.senderId!==r.recipientId&&[r.senderBeforeP,r.senderAfterP,r.recipientBeforeP,r.recipientAfterP].every(p)&&r.senderBeforeP-r.senderAfterP===r.amountP&&r.recipientAfterP-r.recipientBeforeP===r.amountP);
 for(const r of e.cash){if(r.state!=='accepted'){unpostedCash++;if(!['pending','exception'].includes(r.state)||!p(r.amountP)||r.amountP<=0||r.journalEntryNo||transactions.has(r.reference))issue('cash',r.reference,'unexpected_unaccepted_posting');continue;}verify('cash',r,'cash_collection_accepted',r.reviewedBy,[debit(C,r.amountP),credit(W,r.amountP)],[{reference:r.reference,userId:r.customerId,type:'deposit'}],!!r.reviewedBy&&r.reviewedBy!==r.agentId&&r.countedP===r.amountP);}
 for(const r of e.repayments)verify('repayments',r,'loan_repayment',r.loan.applicantId,[debit(W,r.amountP),...(r.principalP?[credit(L,r.principalP)]:[]),...(r.interestP?[credit(I,r.interestP)]:[])],[{reference:r.reference,userId:r.loan.applicantId,type:'loan_repayment',balanceAfterP:r.balanceAfterP}],p(r.principalP)&&p(r.interestP)&&p(r.remainingP)&&r.principalP+r.interestP===r.amountP);
 for(const j of e.journals)if(!usedJ.has(j.entryNo))issue('journal',j.entryNo,'unlinked_journal');
 for(const t of e.transactions)if(!usedT.has(t.reference))issue('transaction',t.reference,'unlinked_transaction');
 const total=Object.values(counts).reduce((n,x)=>n+x.records,0);
 return {status:'scoped_source_reconciliation_only' as const,authorization:'not_authorized' as const,coverage:issueCount?'exceptions':total?'matched':'empty',counts,unpostedCash,issueCount,issues,issuesTruncated:issueCount>issues.length,limitations:['Only individual savings, internal transfers, accepted agent cash intake and loan repayments are covered.','Historical unmatched records require investigation; no automatic repair or opening balance certification.','Does not establish complete institution-wide ledger or financial statement integrity.']};
}
