import {createHash} from 'node:crypto';
import {validateLoanQuote,type LoanQuote} from '../loans/loan-quote';
// Accounting candidate only. Neither status shape nor a caller-supplied
// statement proves a provider transaction. No database or journal writes.
type Claim={id:string;loanId:string;reviewId:string;clientReference:string;providerReference:string|null;status:string;claimHash:string};
type Review={id:string;loanId:string;amountP:number;quoteHash:string;status:string;channel:string;preparedBy:string;reviewedBy:string|null};
type Loan={id:string;amountP:number;term:number;termUnit:string;quoteJson:string|null;status:string;disbursedAt:Date|null};
type Observation={id:string;claimId:string;payloadHash:string;providerReference:string;networkReference:string;amountP:number;feeP:number;currencyEvidence:string};
type Statement={reference:string;providerReference:string;networkReference:string;clientReference:string;currency:string;direction:string;debitP:number;feeP:number;payloadHash:string};
type CandidateInput={claim:Claim;review:Review;loan:Loan;observations:Observation[];statement:Statement;reviewedFeeLimitP:number};
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const id=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,150}$/.test(x);
const minor=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export function projectExternalPayoutAccounting(input:CandidateInput){
 const {claim:c,review:r,loan:l,observations:oo,statement:s,reviewedFeeLimitP:maxFee}=input;
 if(!c||!r||!l||!s||!Array.isArray(oo)||oo.length<1||oo.length>100||
 ![c.id,c.loanId,c.reviewId,c.clientReference,c.providerReference,r.id,r.preparedBy,r.reviewedBy,s.reference,s.networkReference].every(id)||
 c.loanId!==l.id||c.reviewId!==r.id||r.loanId!==l.id||c.status!=='accepted'||r.status!=='reviewed'||r.channel!=='momo'||r.preparedBy===r.reviewedBy||
 c.providerReference===c.clientReference||!hash(c.claimHash)||!hash(r.quoteHash)||!hash(s.payloadHash)||
 l.status!=='approved'||l.disbursedAt!==null||typeof l.quoteJson!=='string'||digest(l.quoteJson)!==r.quoteHash||!minor(maxFee))
 throw Error('Original approved claim and statement evidence required');
 const q=JSON.parse(l.quoteJson) as LoanQuote;validateLoanQuote(q);
 if(q.principalP!==l.amountP||q.term!==l.term||q.unit!==l.termUnit||r.amountP!==q.netP)throw Error('Contractual loan terms differ');
 const seen=new Set<string>(),payloads=new Set<string>();
 // Retain conflicting terminal observations for manual investigation rather
 // than allowing a later response to supersede a different network/fee.
 let currencyConfirmed=false;let fee:number|undefined;
 for(const o of oo){
  if(!o||!id(o.id)||seen.has(o.id)||!hash(o.payloadHash)||payloads.has(o.payloadHash)||o.claimId!==c.id||
   o.providerReference!==c.providerReference||o.networkReference!==s.networkReference||o.amountP!==q.netP||
   !minor(o.feeP)||o.feeP>maxFee||!['missing','explicit_match'].includes(o.currencyEvidence)||
   fee!==undefined&&o.feeP!==fee)throw Error('Conflicting or unmatched payout observations');
  seen.add(o.id);payloads.add(o.payloadHash);fee=o.feeP;currencyConfirmed ||= o.currencyEvidence==='explicit_match';
 }
 if(fee===undefined||s.providerReference!==c.providerReference||s.clientReference!==c.clientReference||
 s.currency!=='GHS'||s.direction!=='debit'||!minor(s.debitP)||!minor(s.feeP)||s.feeP!==fee||
 s.debitP!==q.netP+fee||s.debitP>2147483647)throw Error('Independent statement debit differs');
 // Currency on the statement is distinct from a currency-less status response.
 // Require both for this conservative rehearsal; not a provider capability claim.
 if(!currencyConfirmed)throw Error('Explicit status currency evidence missing');
 const debit=(account:string,amountP:number)=>({account,debitP:amountP,creditP:0});
 const credit=(account:string,amountP:number)=>({account,debitP:0,creditP:amountP});
 const lines=[debit('1040 Loan Portfolio',q.principalP),
 ...(fee?[debit('UNMAPPED: institution-borne provider fee expense',fee)]:[]),
 credit('1020 Mobile money settlement float',s.debitP),
 ...(q.feeP?[credit('4020 Loan Interest & Fee Income',q.feeP)]:[])];
 const debitP=lines.reduce((n,x)=>n+x.debitP,0),creditP=lines.reduce((n,x)=>n+x.creditP,0);
 if(debitP!==creditP||!Number.isSafeInteger(debitP))throw Error('Unbalanced payout candidate');
 const sourceHash=digest(JSON.stringify(['external-payout-accounting-v1',c.id,c.claimHash,r.id,r.quoteHash,c.clientReference,c.providerReference,maxFee,oo.map(o=>[o.id,o.payloadHash,o.amountP,o.feeP,o.currencyEvidence]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),s.reference,s.networkReference,s.payloadHash,s.debitP,s.currency,lines]));
 return {scope:'candidate_external_payout_accounting_only' as const,authorization:'not_authorized' as const,policy:'institution_bears_provider_fee_candidate_only' as const,feeAccountStatus:fee?'unmapped_requires_accountant_review' as const:'not_applicable' as const,sourceHash,principalP:q.principalP,borrowerNetP:q.netP,contractFeeP:q.feeP,providerFeeP:fee,statementDebitP:s.debitP,debitP,creditP,lines,walletChangeP:0 as const};
}
