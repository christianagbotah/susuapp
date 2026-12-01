import {createHash} from 'node:crypto';
import {verifyRepaymentPostings} from './repayment-posting-evidence';
import type {Evidence} from '../journal/source-reconciliation';
import type {LoanQuote} from './loan-quote';
type Journal=Evidence['journals'][number];type Transaction=Evidence['transactions'][number];
type Audit={id:string;entityId:string;actorId:string;actorRole:string;detail:string|null;createdAt:Date};
type Receipt=Parameters<typeof verifyRepaymentPostings>[2][number];
export type PostingLoan={id:string;applicantId:string;quoteJson:string|null;disbursedAt:Date|null;amountP:number;term:number;termUnit:string;repayments:Receipt[]};
export type PostingProof={status:'matched';hash:string}|{status:'DISBURSEMENT_POSTING_UNVERIFIED'|'REPAYMENT_POSTING_UNVERIFIED'|'CONTRACT_TERMS_UNVERIFIED'};
export function disbursementAuditReference(row:Audit){try{const d=JSON.parse(row.detail??'');return typeof d?.journal==='string'&&/^JV-[A-Za-z0-9-]{1,100}$/.test(d.journal)?d.journal:null;}catch{return null;}}
const exact=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function portfolioPostingProofs(loans:PostingLoan[],audits:Audit[],journals:Journal[],transactions:Transaction[],reversed:Set<string>,asOf:Date){
 if(loans.length>500||audits.length>1000||loans.reduce((n,l)=>n+l.repayments.length,0)>5000)throw Error('Portfolio posting evidence limit');
 const jmap=new Map(journals.map(j=>[j.entryNo,j])),tmap=new Map(transactions.map(t=>[t.reference,t])),byLoan=new Map<string,Audit[]>(),claims=new Map<string,number>(),loanIds=new Set<string>();
 if(jmap.size!==journals.length||tmap.size!==transactions.length||!Number.isFinite(+asOf))throw Error('Duplicate or invalid posting evidence');
 for(const a of audits){const list=byLoan.get(a.entityId)??[];list.push(a);byLoan.set(a.entityId,list);const ref=disbursementAuditReference(a);if(ref)claims.set(ref,(claims.get(ref)??0)+1);}
 for(const l of loans){if(!l.id||loanIds.has(l.id))throw Error('Duplicate loan');loanIds.add(l.id);for(const r of l.repayments)if(r.journalEntryNo)claims.set(r.journalEntryNo,(claims.get(r.journalEntryNo)??0)+1);}
 const proofs=new Map<string,PostingProof>();
 for(const l of loans){let reason:Exclude<PostingProof['status'],'matched'>='CONTRACT_TERMS_UNVERIFIED';try{
  const q=JSON.parse(l.quoteJson??'null') as LoanQuote;if(!q||!l.disbursedAt||!Number.isFinite(+l.disbursedAt)||l.disbursedAt>asOf||q.principalP!==l.amountP||q.term!==l.term||q.unit!==l.termUnit||![q.principalP,q.netP,q.feeP].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647)||q.netP<=0||q.netP+q.feeP!==q.principalP)throw Error();
  // PostgreSQL CURRENT_TIMESTAMP represents transaction start, not the later application-clock disbursement instant.
  // Exact linked identities and recorded amounts establish the match; mixed clocks cannot prove event order.
  reason='DISBURSEMENT_POSTING_UNVERIFIED';const aa=byLoan.get(l.id)??[];if(aa.length!==1)throw Error();const a=aa[0],d=JSON.parse(a.detail??''),ref='LOAN-'+l.id,jref=disbursementAuditReference(a);if(!jref||claims.get(jref)!==1||reversed.has(jref)||!a.actorId||a.actorRole!=='admin'||!Number.isFinite(+a.createdAt)||a.createdAt>asOf||d.reference!==ref||d.method!=='wallet'||!exact(d.quote,q))throw Error();
  const j=jmap.get(jref),t=tmap.get(ref),lines=[['1040 Loan Portfolio',q.principalP,0],['2030 Member Wallet Liability',0,q.netP],...(q.feeP?[['4020 Loan Interest & Fee Income',0,q.feeP]]:[])].map(v=>JSON.stringify(v)).sort();
  if(!j||j.source!=='loan_disbursement'||j.postedByUserId!==a.actorId||!exact(j.lines.map(v=>JSON.stringify([v.account,v.debitP,v.creditP])).sort(),lines)||!t||t.userId!==l.applicantId||t.type!=='loan_disbursement'||t.amountP!==q.netP||t.currency!=='GHS'||t.status!=='completed'||!Number.isSafeInteger(t.balanceAfterP)||t.balanceAfterP<0||t.balanceAfterP>2147483647)throw Error();
  reason='REPAYMENT_POSTING_UNVERIFIED';const rr=[...l.repayments].sort((a,b)=>a.reference.localeCompare(b.reference));if(rr.some(r=>!r.journalEntryNo||claims.get(r.journalEntryNo)!==1||reversed.has(r.journalEntryNo)))throw Error();
  const rj=rr.flatMap(r=>{const j=r.journalEntryNo?jmap.get(r.journalEntryNo):undefined;return j?[j]:[];}),rt=rr.flatMap(r=>{const t=tmap.get(r.reference);return t?[t]:[];});verifyRepaymentPostings(l.id,l.applicantId,rr,rj,rt,0);
  const canonicalJournal=(x:Journal)=>[x.entryNo,x.source,x.postedByUserId,x.lines.map(v=>JSON.stringify([v.account,v.debitP,v.creditP])).sort()];
  const canonicalTxn=(x:Transaction)=>[x.reference,x.userId,x.type,x.amountP,x.currency,x.status,x.balanceAfterP];
  const hash=createHash('sha256').update(JSON.stringify(['loan-source-v1',a.id,a.actorId,a.createdAt,d.quote,canonicalJournal(j),canonicalTxn(t),rr.map(r=>[r.loanId,r.requestId,r.reference,r.journalEntryNo,r.balanceAfterP,r.amountP,r.principalP,r.interestP,r.remainingP]),rj.map(canonicalJournal),rt.map(canonicalTxn)])).digest('hex');proofs.set(l.id,{status:'matched',hash});
 }catch{proofs.set(l.id,{status:reason});}}
 return proofs;
}
