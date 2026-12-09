export type CorrectionSource={receiptId:string;reference:string;sourceHash:string;amountP:number;principalP:number;interestP:number;paidP:number;remainingP:number;loanStatus:'active'|'repaid';restoredPaidP:number;restoredRemainingP:number;restoredNextDueDate:string;restoredStatus:'active'};
export type Posting={id:string;loanId:string;receiptId:string;reviewId:string;postedBy:string;postedAt:string;journalEntryNo:string;transactionRef:string;balanceBeforeP:number;balanceAfterP:number;amountP:number;principalP:number;interestP:number;paidBeforeP:number;paidAfterP:number;remainingBeforeP:number;remainingAfterP:number};
export type CorrectionReview=CorrectionSource&{id:string;loanId:string;requestId:string;revision:number;preparedBy:string;preparationNote:string;status:'pending'|'reviewed'|'rejected';reviewedBy:string|null;reviewedAt:string|null;reviewNote:string|null;createdAt:string;sourceCurrent:boolean;posting:Posting|null};
export type CorrectionReport={scope:'repayment_correction_review_only';authorization:'not_authorized';loanId:string;postingEnabled:boolean;source:CorrectionSource|null;rows:CorrectionReview[]};
const minor=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
const text=(v:unknown,max=500):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const fields=['receiptId','reference','sourceHash','amountP','principalP','interestP','paidP','remainingP','loanStatus','restoredPaidP','restoredRemainingP','restoredNextDueDate','restoredStatus'] as const;
function validateSource(s:CorrectionSource,loan:string){
 if(!s||!text(s.receiptId,200)||!text(s.reference,300)||!s.reference.startsWith('REPAY-'+loan+'-')||!/^[a-f0-9]{64}$/.test(s.sourceHash)||![s.amountP,s.principalP,s.interestP,s.paidP,s.remainingP,s.restoredPaidP,s.restoredRemainingP].every(minor)||s.amountP===0||s.principalP+s.interestP!==s.amountP||s.paidP-s.amountP!==s.restoredPaidP||s.remainingP+s.amountP!==s.restoredRemainingP||s.paidP+s.remainingP>2147483647||!['active','repaid'].includes(s.loanStatus)||(s.loanStatus==='repaid')!==(s.remainingP===0)||s.restoredStatus!=='active'||!/^20\d{2}-\d{2}-\d{2}$/.test(s.restoredNextDueDate)||!Number.isFinite(Date.parse(s.restoredNextDueDate))||new Date(s.restoredNextDueDate).toISOString().slice(0,10)!==s.restoredNextDueDate)throw Error('Invalid repayment correction source');
}
export function validateCorrectionReport(r:CorrectionReport,loan:string){
 if(!r||r.scope!=='repayment_correction_review_only'||r.authorization!=='not_authorized'||r.loanId!==loan||typeof r.postingEnabled!=='boolean'||!Array.isArray(r.rows)||r.rows.length>100)throw Error('Unconfirmed repayment correction history');
 if(r.source!==null)validateSource(r.source,loan);
 const ids=new Set<string>(),requests=new Set<string>(),postedReceipts=new Set<string>(),postedJournals=new Set<string>();
 for(const [i,x] of r.rows.entries()){
  validateSource(x,loan);
  if(x.loanId!==loan||!text(x.id,200)||ids.has(x.id)||!text(x.requestId,200)||requests.has(x.requestId)||x.revision!==r.rows.length-i||!text(x.preparedBy,200)||!text(x.preparationNote)||x.preparationNote.trim().length<10||!Number.isFinite(Date.parse(x.createdAt))||!['pending','reviewed','rejected'].includes(x.status)||x.sourceCurrent!==(!!r.source&&fields.every(k=>x[k]===r.source![k])))throw Error('Invalid correction record');
  if(x.status==='pending'?(i!==0||x.reviewedBy!==null||x.reviewedAt!==null||x.reviewNote!==null):(!text(x.reviewedBy,200)||x.reviewedBy===x.preparedBy||!x.reviewedAt||!Number.isFinite(Date.parse(x.reviewedAt))||Date.parse(x.reviewedAt)<Date.parse(x.createdAt)||!text(x.reviewNote)||x.reviewNote.trim().length<10))throw Error('Invalid independent decision');
  if(x.posting!==null){const p=x.posting;if(!p||x.status!=='reviewed'||x.sourceCurrent||!text(p.id,200)||p.loanId!==loan||p.receiptId!==x.receiptId||p.reviewId!==x.id||p.postedBy!==x.reviewedBy||!Number.isFinite(Date.parse(p.postedAt))||Date.parse(p.postedAt)<Date.parse(x.reviewedAt!)||!/^JV-R-JV-[A-Za-z0-9-]+$/.test(p.journalEntryNo)||p.transactionRef!=='REV-'+x.reference||postedReceipts.has(p.receiptId)||postedJournals.has(p.journalEntryNo)||![p.balanceBeforeP,p.balanceAfterP].every(minor)||p.balanceAfterP-p.balanceBeforeP!==x.amountP||p.amountP!==x.amountP||p.principalP!==x.principalP||p.interestP!==x.interestP||p.paidBeforeP!==x.paidP||p.paidAfterP!==x.restoredPaidP||p.remainingBeforeP!==x.remainingP||p.remainingAfterP!==x.restoredRemainingP)throw Error('Invalid linked reversal posting');postedReceipts.add(p.receiptId);postedJournals.add(p.journalEntryNo);}
  ids.add(x.id);requests.add(x.requestId);
 }
 return r;
}
export type CorrectionAction={kind:'prepare';requestId:string;sourceHash:string;receiptId:string;note:string;revision:number}|{kind:'decision';id:string;decision:'reviewed'|'rejected';note:string};
export function confirmCorrection(r:CorrectionReport,a:CorrectionAction,o:{id:string;status:string;authorization:string}){
 const x=r.rows.find(x=>x.id===o?.id);
 if(!x||o.authorization!=='not_authorized'||x.status!==o.status)throw Error('Unconfirmed correction outcome');
 if(a.kind==='prepare'?(x.requestId!==a.requestId||x.sourceHash!==a.sourceHash||x.receiptId!==a.receiptId||x.preparationNote!==a.note||x.revision!==a.revision):(x.id!==a.id||x.status!==a.decision||x.reviewNote!==a.note))throw Error('Recorded correction differs');
 return x;
}

export function confirmPosting(r:CorrectionReport,id:string,o:{posting:Posting;authorization:string}){const row=r.rows.find(x=>x.id===id),p=row?.posting;if(!p||o?.authorization!=='not_authorized'||!o.posting||Object.entries(p).some(([k,v])=>o.posting[k as keyof Posting]!==v))throw Error('Reversal posting not confirmed');return p;}
