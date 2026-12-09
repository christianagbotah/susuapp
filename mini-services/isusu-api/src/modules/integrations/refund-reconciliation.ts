import {requireRefundProviderCapacity} from './refund-settlement-proof';
export const REFUND_EVIDENCE_LIMIT=500;
type Posting={id:string;reviewId:string;paymentIntentId:string;provider:string;providerRefundReference:string;payloadHash:string;amountP:number;postedBy:string;balanceBeforeP:number;balanceAfterP:number;transactionRef:string;journalEntryNo:string;createdAt:Date;txn:{reference:string;userId:string;type:string;status:string;currency:string;amountP:number;balanceAfterP:number|null}|null;journal:{entryNo:string;source:string|null;postedByUserId:string|null;lines:{account:string;debitP:number;creditP:number}[]}|null;auditMatches:boolean};
export type RefundReviewEvidence={id:string;paymentIntentId:string;amountP:number;status:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;createdAt:Date;decisionCode:string|null;posting:Posting|null};
export type RefundEvidenceParent={id:string;userId:string;provider:string;providerReference:string|null;mode:string;amountP:number;status:string;settledAt:Date|null;originalMatches:boolean;refunds:RefundReviewEvidence[]};
const valid=(x:number)=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647;
const date=(x:Date|null,asOf:Date)=>x instanceof Date&&Number.isFinite(+x)&&x<=asOf;
export function summarizeRefundEvidence(parents:RefundEvidenceParent[],asOf:Date){
 const count=parents.reduce((n,p)=>n+p.refunds.length,0);
 if(!Number.isFinite(+asOf)||count>REFUND_EVIDENCE_LIMIT)throw Error('Complete bounded refund evidence required');
 const buckets=['sandbox','live'].map(mode=>({mode,total:0,pending:0,reviewedUnposted:0,rejected:0,postedMatches:0,exceptions:0,postedAmountP:0}));
 const ids=new Set<string>(),refs=new Map<string,number>(),postIds=new Map<string,number>(),journalIds=new Map<string,number>(),txnIds=new Map<string,number>();
 const add=(m:Map<string,number>,k:string)=>m.set(k,(m.get(k)??0)+1);
 for(const p of parents)for(const r of p.refunds){if(!r.id||ids.has(r.id))throw Error('Duplicate refund review evidence');ids.add(r.id);if(r.posting){add(refs,r.posting.provider+':'+r.posting.providerRefundReference);add(postIds,r.posting.id);add(journalIds,r.posting.journalEntryNo);add(txnIds,r.posting.transactionRef);}}
 for(const p of parents){
  const b=buckets.find(b=>b.mode===p.mode);if(!b)throw Error('Unknown refund mode');
  const reserved=p.refunds.filter(r=>r.status!=='rejected').reduce((n,r)=>n+r.amountP,0),overCap=!valid(p.amountP)||reserved>p.amountP;
  for(const r of p.refunds){
   b.total++;const c=r.posting;
   const decision=r.status==='pending'?r.reviewedBy===null&&r.reviewedAt===null&&r.decisionCode===null:!!r.reviewedBy&&r.reviewedBy!==r.preparedBy&&date(r.reviewedAt,asOf)&&r.reviewedAt!>=r.createdAt&&r.decisionCode===(r.status==='reviewed'?'evidence_reviewed':'evidence_insufficient');
   if(overCap||!p.originalMatches||p.status!=='success'||r.paymentIntentId!==p.id||!valid(r.amountP)||r.amountP===0||!r.preparedBy||!date(r.createdAt,asOf)||!['pending','reviewed','rejected'].includes(r.status)||!decision){b.exceptions++;continue;}
   if(!c){if(r.status==='pending')b.pending++;else if(r.status==='reviewed')b.reviewedUnposted++;else b.rejected++;continue;}
   try{requireRefundProviderCapacity(p.provider,r.amountP,p.amountP,p.settledAt,c.createdAt);}catch{b.exceptions++;continue;}
   const t=c.txn,j=c.journal;
   if(p.mode!=='sandbox'||r.status!=='reviewed'||!c.id||c.reviewId!==r.id||c.paymentIntentId!==p.id||c.provider!==p.provider||!p.providerReference||c.providerRefundReference===p.providerReference||!(/^[A-Za-z0-9_-]{8,150}$/).test(c.providerRefundReference)||!(/^[a-f0-9]{64}$/).test(c.payloadHash)||c.amountP!==r.amountP||c.postedBy!==r.reviewedBy||!date(c.createdAt,asOf)||c.createdAt<r.reviewedAt!||!valid(c.balanceBeforeP)||!valid(c.balanceAfterP)||c.balanceBeforeP-c.balanceAfterP!==c.amountP||refs.get(c.provider+':'+c.providerRefundReference)!==1||postIds.get(c.id)!==1||journalIds.get(c.journalEntryNo)!==1||txnIds.get(c.transactionRef)!==1||!c.auditMatches||c.transactionRef!=='REFUND-'+r.id||!t||t.reference!==c.transactionRef||t.userId!==p.userId||t.type!=='withdrawal'||t.status!=='completed'||t.currency!=='GHS'||t.amountP!==c.amountP||t.balanceAfterP!==c.balanceAfterP||!j||j.entryNo!==c.journalEntryNo||j.source!=='wallet_refund:'+r.id||j.postedByUserId!==c.postedBy||j.lines.length!==2||!j.lines.some(l=>l.account==='2030 Member Wallet Liability'&&l.debitP===c.amountP&&l.creditP===0)||!j.lines.some(l=>l.account==='1020 Mobile money settlement float'&&l.creditP===c.amountP&&l.debitP===0)){b.exceptions++;continue;}
   b.postedMatches++;b.postedAmountP+=c.amountP;
  }
 }
 return buckets;
}
