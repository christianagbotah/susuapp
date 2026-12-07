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

export type PayoutAction={kind:'prepare';channel:'momo'|'bank';requestId:string;revision:number}|{kind:'decision';id:string;decision:'reviewed'|'rejected'};
export type PayoutActionResult={id:string;status:string;authorization:string;amountP?:number};
export function nextPayoutRevision(report:PayoutReviews):number{
 const latest=report.rows[0];
 if(report.loanStatus!=='approved'||latest&&latest.status!=='rejected'||report.rows.length>=100)throw Error('No new review permitted');
 return (latest?.revision??0)+1;
}
export function confirmPayoutAction(report:PayoutReviews,action:PayoutAction,result:PayoutActionResult){
 if(!result||result.authorization!=='not_authorized'||typeof result.id!=='string'||!result.id||!['pending','reviewed','rejected'].includes(result.status))throw Error('Unconfirmed payout review');
 const row=report.rows.find(r=>r.id===result.id);
 if(!row||row.status!==result.status)throw Error('Review not confirmed in recorded history');
 if(action.kind==='prepare'){
  if(row.requestId!==action.requestId||row.channel!==action.channel||row.revision!==action.revision||row.amountP!==result.amountP)throw Error('Recorded proposal does not match request');
 }else if(row.id!==action.id||row.status!==action.decision||!row.independentReview)throw Error('Recorded decision does not match request');
 return row;
}
