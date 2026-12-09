import {verifiedCollection} from '../susu/contribution-evidence';
import {reconcileRepaymentEvidence} from '../loans/repayment-evidence';
import type {LoanQuote} from '../loans/loan-quote';
type Transaction={reference:string;userId:string;type:string;status:string;currency:string;amountP:number;date:Date};
type Line={account:string;debitP:number;creditP:number};
type Journal={entryNo:string;source:string|null;postedByUserId:string|null;lines:Line[]};
type Contribution=Parameters<typeof verifiedCollection>[0]&{id:string};
type Payout={settledAt:Date;id:string;groupId:string;round:number;amountP:number;beneficiaryId:string;authorizedBy:string;transactionRef:string;journalEntryNo:string;draftId:string;draft:{id:string;groupId:string;round:number;amountP:number;beneficiaryId:string;status:string;preparedBy:string;reviewedBy:string|null}};
type Loan={id:string;applicantId:string;amountP:number;term:number;termUnit:string;status:string;quoteJson:string|null;disbursedAt:Date|null;totalPaidP:number;remainingBalanceP:number;repayments:Parameters<typeof reconcileRepaymentEvidence>[4];effectiveRepayments?:Parameters<typeof reconcileRepaymentEvidence>[4];repaymentHistoryInvalid?:boolean};
type Audit={entityId:string;actorId:string;detail:string|null};
const W='2030 Member Wallet Liability',S='2010 Member Savings Deposits (Susu)',L='1040 Loan Portfolio',I='4020 Loan Interest & Fee Income';
const validP=(p:number)=>Number.isSafeInteger(p)&&p>=0&&p<=2147483647;
const add=(a:number,b:number)=>{const x=a+b;if(!Number.isSafeInteger(x))throw Error('Arithmetic limit');return x;};
const line=(account:string,debitP:number,creditP:number)=>({account,debitP,creditP});
function equalLines(j:Journal|undefined,source:string,actor:string,expected:Line[]){const key=(l:Line)=>JSON.stringify([l.account,l.debitP,l.creditP]);return !!j&&j.source===source&&j.postedByUserId===actor&&JSON.stringify(j.lines.map(key).sort())===JSON.stringify(expected.map(key).sort());}
function matches(t:Transaction|undefined,user:string,type:string,amount:number){return !!t&&t.userId===user&&t.type===type&&t.status==='completed'&&t.currency==='GHS'&&t.amountP===amount;}
export function portfolioReconciliation(e:{groups:{id:string;contributionFrequency:string}[];contributions:Contribution[];payouts:Payout[];loans:Loan[];audits:Audit[];transactions:Transaction[];journals:Journal[];individualSavingsP:number;invalidSavingsWallets:number;accounts:{account:string;closingP:number}[];unresolvedLabels:number},asOf:Date){
 const issues:Record<string,number>={};const issue=(k:string)=>{issues[k]=(issues[k]??0)+1;};
 const groups=new Map(e.groups.map(g=>[g.id,g.contributionFrequency])),tx=new Map(e.transactions.map(t=>[t.reference,t])),js=new Map(e.journals.map(j=>[j.entryNo,j]));
 if(groups.size!==e.groups.length||tx.size!==e.transactions.length||js.size!==e.journals.length)throw Error('Duplicate snapshot identity');
 const usedT=new Set<string>(),usedJ=new Set<string>();
 function claim(t:string|null,j:string|null){if(!t||!j)return false;const ok=!usedT.has(t)&&!usedJ.has(j);usedT.add(t);usedJ.add(j);return ok;}
 const balances=new Map<string,number>();let contributionsP=0,payoutsP=0,verifiedContributions=0,verifiedPayouts=0,verifiedLoans=0,principalP=0,interestP=0;
 for(const r of e.contributions){const f=groups.get(r.groupId),unique=claim(r.transactionRef,r.journalEntryNo);if(!unique||!f||!Number.isFinite(+r.date)||r.date>asOf||!verifiedCollection(r,tx.get(r.transactionRef??''),js.get(r.journalEntryNo??''),f)){issue('group_contribution_unverified');continue;}verifiedContributions++;contributionsP=add(contributionsP,r.amountP);balances.set(r.groupId,add(balances.get(r.groupId)??0,r.amountP));}
 for(const r of e.payouts){const d=r.draft,unique=claim(r.transactionRef,r.journalEntryNo);if(!unique||!groups.has(r.groupId)||!Number.isFinite(+r.settledAt)||r.settledAt>asOf||!validP(r.amountP)||r.amountP===0||r.transactionRef!=='SUSU-PAYOUT-'+r.draftId||d.id!==r.draftId||d.groupId!==r.groupId||d.round!==r.round||d.amountP!==r.amountP||d.beneficiaryId!==r.beneficiaryId||d.status!=='reviewed'||!d.reviewedBy||new Set([d.preparedBy,d.reviewedBy,r.authorizedBy]).size!==3||!matches(tx.get(r.transactionRef),r.beneficiaryId,'susu_payout',r.amountP)||!equalLines(js.get(r.journalEntryNo),'susu_payout',r.authorizedBy,[line(S,r.amountP,0),line(W,0,r.amountP)])){issue('group_payout_unverified');continue;}verifiedPayouts++;payoutsP=add(payoutsP,r.amountP);balances.set(r.groupId,add(balances.get(r.groupId)??0,-r.amountP));}
 for(const n of balances.values())if(n<0)issue('negative_group_obligation');
 const auditByLoan=new Map<string,Audit[]>();for(const a of e.audits){const list=auditByLoan.get(a.entityId)??[];list.push(a);auditByLoan.set(a.entityId,list);}
 for(const r of e.loans){
  try{if(r.repaymentHistoryInvalid||!['active','defaulted','repaid'].includes(r.status)||!r.disbursedAt||!r.quoteJson||r.disbursedAt>asOf)throw Error();
   const q=JSON.parse(r.quoteJson) as LoanQuote;if(q.principalP!==r.amountP||q.term!==r.term||q.unit!==r.termUnit||!validP(q.feeP)||q.netP!==q.principalP-q.feeP||q.netP<=0)throw Error();
   const audits=auditByLoan.get(r.id)??[];if(audits.length!==1)throw Error();const a=audits[0],d=JSON.parse(a.detail??'null'),ref='LOAN-'+r.id;
   if(!d||d.reference!==ref||d.method!=='wallet'||JSON.stringify(d.quote)!==JSON.stringify(q)||typeof d.journal!=='string'||!claim(ref,d.journal)||!matches(tx.get(ref),r.applicantId,'loan_disbursement',q.netP)||!equalLines(js.get(d.journal),'loan_disbursement',a.actorId,[line(L,q.principalP,0),line(W,0,q.netP),...(q.feeP?[line(I,0,q.feeP)]:[])]))throw Error();
   const s=reconcileRepaymentEvidence(q,r.disbursedAt,r.totalPaidP,r.remainingBalanceP,r.effectiveRepayments??r.repayments,asOf);
   for(const p of r.repayments){if(!claim(p.reference,p.journalEntryNo)||!matches(tx.get(p.reference),r.applicantId,'loan_repayment',p.amountP)||!equalLines(js.get(p.journalEntryNo),'loan_repayment',r.applicantId,[line(W,p.amountP,0),...(p.principalP?[line(L,0,p.principalP)]:[]),...(p.interestP?[line(I,0,p.interestP)]:[])]))throw Error();}
   if((r.status==='repaid')!==(s.remainingP===0))throw Error();verifiedLoans++;principalP=add(principalP,s.principalOutstandingP);interestP=add(interestP,s.interestOutstandingP);
  }catch{issue('loan_evidence_unverified');}
 }
 for(const j of e.journals)if(!usedJ.has(j.entryNo))issue('unlinked_portfolio_journal');
 for(const t of e.transactions)if(!usedT.has(t.reference))issue('unlinked_portfolio_transaction');
 if(e.invalidSavingsWallets)issues.invalid_savings_wallets=e.invalidSavingsWallets;
 if(e.unresolvedLabels)issues.unresolved_account_labels=e.unresolvedLabels;
 const rows=new Map(e.accounts.map(a=>[a.account,a.closingP]));const savingsGL=rows.get(S),loanGL=rows.get(L);
 if(savingsGL===undefined||loanGL===undefined)issue('control_account_absent');
 if((savingsGL??0)>0||(loanGL??0)<0)issue('abnormal_control_balance');
 const groupNetP=add(contributionsP,-payoutsP),combinedP=add(e.individualSavingsP,groupNetP);
 const coverage=Object.keys(issues).length?'incomplete':(e.contributions.length+e.payouts.length+e.loans.length===0?'empty':(combinedP===-(savingsGL??0)&&principalP===(loanGL??0)?'arithmetic_match':'difference'));
 return {status:'portfolio_control_comparison_only' as const,authorization:'not_authorized' as const,coverage,issues,group:{contributionCount:e.contributions.length,verifiedContributions,payoutCount:e.payouts.length,verifiedPayouts,contributionsP,payoutsP,groupNetP,individualSavingsP:e.individualSavingsP,combinedP,recordedLiabilityP:savingsGL===undefined?null:-savingsGL,differenceP:savingsGL===undefined?null:add(combinedP,savingsGL)},loans:{recordCount:e.loans.length,verifiedLoans,principalP,interestP,recordedPrincipalP:loanGL??null,differenceP:loanGL===undefined?null:add(principalP,-loanGL)},limitations:['Verified operational evidence only; excluded historical records may contain additional obligations or exposure.','Loan interest is contractual, not accrued income or impairment. Group balances are net matched receipts, not certified opening obligations.','No journal repair, statement certification, collection or settlement authority.']};
}
