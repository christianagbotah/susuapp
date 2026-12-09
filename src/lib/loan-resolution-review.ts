export type ResolutionKind='negotiated_settlement'|'write_off';
export type ResolutionSource={sourceHash:string;principalP:number;interestP:number;daysPastDue:number;writeOffEligible:boolean};
export type ResolutionRow={id:string;loanId:string;requestId:string;revision:number;kind:ResolutionKind;recoveryP:number;principalP:number;interestP:number;principalRecoveryP:number;interestRecoveryP:number;principalConcessionP:number;interestConcessionP:number;sourceHash:string;loanStatus:string;preparationNote:string;status:'pending'|'reviewed'|'rejected';reviewedAt:string|null;reviewNote:string|null;createdAt:string;sourceCurrent:boolean;independentReview:boolean};
export type ResolutionReport={scope:'loan_resolution_review_only';authorization:'not_authorized';loanId:string;loanStatus:string;source:ResolutionSource|null;rows:ResolutionRow[]};
const money=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const text=(v:unknown,max=500):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validateResolutionReport(r:ResolutionReport,loanId:string){
 if(!r||r.scope!=='loan_resolution_review_only'||r.authorization!=='not_authorized'||r.loanId!==loanId||!text(r.loanStatus,50)||!Array.isArray(r.rows)||r.rows.length>100)throw Error('Unconfirmed resolution history');
 const s=r.source;
 if(s!==null&&(!s||!['active','defaulted'].includes(r.loanStatus)||!hash(s.sourceHash)||!money(s.principalP)||!money(s.interestP)||s.principalP+s.interestP<=0||s.principalP+s.interestP>2147483647||!money(s.daysPastDue)||typeof s.writeOffEligible!=='boolean'||s.writeOffEligible!==(r.loanStatus==='defaulted'&&s.daysPastDue>0&&s.principalP>0)))throw Error('Invalid current source');
 const ids=new Set<string>(),requests=new Set<string>();
 for(const [i,x] of r.rows.entries()){
  if(!x||!text(x.id,200)||ids.has(x.id)||!uuid.test(x.requestId)||requests.has(x.requestId)||x.loanId!==loanId||!Number.isSafeInteger(x.revision)||x.revision!==r.rows.length-i||!['negotiated_settlement','write_off'].includes(x.kind)||!['active','defaulted'].includes(x.loanStatus)||!['pending','reviewed','rejected'].includes(x.status)||!hash(x.sourceHash)||!text(x.preparationNote)||x.preparationNote.trim().length<10||!Number.isFinite(Date.parse(x.createdAt))||typeof x.sourceCurrent!=='boolean'||typeof x.independentReview!=='boolean')throw Error('Invalid resolution record');
  if(![x.recoveryP,x.principalP,x.interestP,x.principalRecoveryP,x.interestRecoveryP,x.principalConcessionP,x.interestConcessionP].every(money)||x.principalP+x.interestP>2147483647||x.principalRecoveryP+x.principalConcessionP!==x.principalP||x.interestRecoveryP+x.interestConcessionP!==x.interestP||x.principalRecoveryP+x.interestRecoveryP!==x.recoveryP||x.principalConcessionP+x.interestConcessionP<=0||(x.kind==='write_off'?(x.recoveryP!==0||x.loanStatus!=='defaulted'||x.principalP<=0):x.recoveryP<=0))throw Error('Resolution arithmetic mismatch');
  if(x.sourceCurrent&&(!s||x.sourceHash!==s.sourceHash||x.loanStatus!==r.loanStatus||x.principalP!==s.principalP||x.interestP!==s.interestP||x.kind==='write_off'&&!s.writeOffEligible))throw Error('Current source mismatch');
  if(x.status==='pending'?(i!==0||x.reviewedAt!==null||x.reviewNote!==null||x.independentReview):(!x.reviewedAt||!Number.isFinite(Date.parse(x.reviewedAt))||Date.parse(x.reviewedAt)<Date.parse(x.createdAt)||!text(x.reviewNote)||x.reviewNote.trim().length<10||!x.independentReview))throw Error('Invalid independent decision');
  ids.add(x.id);requests.add(x.requestId);
 }
 return r;
}
export type ResolutionAction={kind:'prepare';requestId:string;resolution:ResolutionKind;recoveryP:number;sourceHash:string;note:string;revision:number}|{kind:'decision';id:string;decision:'reviewed'|'rejected';note:string};
export function confirmResolutionAction(r:ResolutionReport,a:ResolutionAction,outcome:{id:string;status:string;authorization:string}){
 const row=r.rows.find(x=>x.id===outcome?.id);
 if(!row||outcome.authorization!=='not_authorized'||row.status!==outcome.status)throw Error('Unconfirmed review');
 if(a.kind==='prepare'?(row.requestId!==a.requestId||row.kind!==a.resolution||row.recoveryP!==a.recoveryP||row.sourceHash!==a.sourceHash||row.preparationNote!==a.note||row.revision!==a.revision):(row.id!==a.id||row.status!==a.decision||row.reviewNote!==a.note||!row.independentReview))throw Error('Recorded terms differ');
 return row;
}
