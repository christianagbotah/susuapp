export type PayoutReviewRow={id:string;loanId:string;requestId:string;revision:number;channel:'momo'|'bank';amountP:number;status:'pending'|'reviewed'|'rejected';createdAt:string;reviewedAt:string|null;sourceCurrent:boolean;independentReview:boolean};
export type PayoutReviews={scope:'external_loan_payout_review_only';authorization:'not_authorized';loanStatus:string;rows:PayoutReviewRow[]};
export function validatePayoutReviews(value:PayoutReviews,loanId:string){
 if(!loanId||!value||value.scope!=='external_loan_payout_review_only'||value.authorization!=='not_authorized'||!['pending','approved','active','repaid','rejected','defaulted'].includes(value.loanStatus)||!Array.isArray(value.rows)||value.rows.length>100)throw Error('Incomplete payout review history');
 const ids=new Set<string>(),requests=new Set<string>();let revision=value.rows.length;
 for(const r of value.rows){
  if(!r||r.loanId!==loanId||typeof r.id!=='string'||!r.id||ids.has(r.id)||typeof r.requestId!=='string'||!r.requestId||requests.has(r.requestId)||r.revision!==revision--||!['momo','bank'].includes(r.channel)||!Number.isSafeInteger(r.amountP)||r.amountP<=0||r.amountP>2147483647||!['pending','reviewed','rejected'].includes(r.status)||!Number.isFinite(Date.parse(r.createdAt))||typeof r.sourceCurrent!=='boolean'||typeof r.independentReview!=='boolean'||r.sourceCurrent&&value.loanStatus!=='approved')throw Error('Invalid payout review');
  if(r.status==='pending'?(r.reviewedAt!==null||r.independentReview):(!r.reviewedAt||!Number.isFinite(Date.parse(r.reviewedAt))||Date.parse(r.reviewedAt)<Date.parse(r.createdAt)||!r.independentReview))throw Error('Invalid independent decision');
  if(r.revision!==value.rows.length&&r.status!=='rejected')throw Error('Non-rejected review superseded');
  ids.add(r.id);requests.add(r.requestId);
 }
 return value;
}
