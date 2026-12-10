import {projectExternalPayoutAccounting} from './external-payout-accounting';
type Candidate=Parameters<typeof projectExternalPayoutAccounting>[0];
type Receipt={id:string;claimId:string;statementReference:string;statementHash:string;sourceHash:string;amountP:number;networkReference:string;postedBy:string;journalEntryNo:string;activatedAt:Date;createdAt:Date};
type Journal={entryNo:string;source:string|null;postedByUserId:string|null;date:Date;lines:{account:string;debitP:number;creditP:number}[]};
type Audit={actorId:string;actorRole:string;entityId:string;detail:string|null;createdAt:Date};
export type ExternalPayoutEvidence={claim:Candidate['claim']&{claimedBy:string;createdAt:Date;acceptedAt:Date|null};review:Candidate['review'];loan:Candidate['loan']&{disbursementMethod:string};observations:Candidate['observations'];receipt:Receipt|null;journal:Journal|null;audit:Audit[];applicationStage:string|null;approvalStatus:string|null};
const date=(x:unknown,asOf:Date):x is Date=>x instanceof Date&&Number.isFinite(+x)&&x<=asOf;
const hex=(x:string)=>/^[a-f0-9]{64}$/.test(x);
const key=(x:{account:string;debitP:number;creditP:number})=>JSON.stringify([x.account,x.debitP,x.creditP]);
// Read-only synthetic evidence reconciliation. Never treats a reconstructed
// statement digest as authenticated merchant evidence or funding certification.
export function summarizeExternalPayoutEvidence(rows:ExternalPayoutEvidence[],asOf:Date){
 if(!date(asOf,asOf)||rows.length>500||rows.reduce((n,r)=>n+r.observations.length,0)>5000)throw Error('Complete bounded payout evidence required');
 const ids=new Set<string>(),unique=new Map<string,number>();
 const add=(k:string)=>unique.set(k,(unique.get(k)??0)+1);
 const keys=(r:ExternalPayoutEvidence)=>r.receipt?['receipt:'+r.receipt.id,'statement:'+r.receipt.statementReference,'statementHash:'+r.receipt.statementHash,'network:'+r.receipt.networkReference,'journal:'+r.receipt.journalEntryNo]:[];
 for(const r of rows){if(!r.claim.id||ids.has(r.claim.id))throw Error('Duplicate claim evidence');ids.add(r.claim.id);add('loan:'+r.claim.loanId);add('client:'+r.claim.clientReference);if(r.claim.providerReference)add('provider:'+r.claim.providerReference);for(const k of keys(r))add(k);}
 const counts={claims:rows.length,awaitingAcknowledgement:0,acceptedUnsettled:0,matchedSyntheticSettlements:0,exceptions:0};
 let matchedPrincipalP=0;
 const issues:{claimId:string;code:string}[]=[];
 for(const r of rows){
  const {claim:c,review:v,loan:l,receipt:s,journal:j}=r;
  let code='claim_identity_mismatch';
  try{
   if(c.loanId!==l.id||c.reviewId!==v.id||v.loanId!==l.id||v.status!=='reviewed'||v.channel!=='momo'||!c.claimedBy||v.reviewedBy!==c.claimedBy||v.preparedBy===c.claimedBy||!hex(c.claimHash)||!date(c.createdAt,asOf)||unique.get('loan:'+c.loanId)!==1||unique.get('client:'+c.clientReference)!==1||c.providerReference&&unique.get('provider:'+c.providerReference)!==1)throw Error();
   if(!s){
    code='unsettled_claim_state_mismatch';
    if(l.status!=='approved'||l.disbursedAt!==null||j||r.audit.length||r.applicationStage!=='approved'||r.approvalStatus!=='approved')throw Error();
    if(c.status==='claimed'&&c.providerReference===null&&c.acceptedAt===null&&r.observations.length===0){counts.awaitingAcknowledgement++;continue;}
    if(c.status==='accepted'&&c.providerReference&&date(c.acceptedAt,asOf)){
     if(r.observations.some(o=>o.claimId!==c.id||o.providerReference!==c.providerReference||o.amountP!==v.amountP||!hex(o.payloadHash)))throw Error();
     counts.acceptedUnsettled++;continue;
    }
    throw Error();
   }
   code='settlement_identity_mismatch';
   if(c.status!=='accepted'||!c.providerReference||!date(c.acceptedAt,asOf)||!date(s.createdAt,asOf)||!date(s.activatedAt,asOf)||s.activatedAt<c.acceptedAt||s.claimId!==c.id||s.postedBy!==c.claimedBy||keys(r).some(k=>unique.get(k)!==1)||l.status!=='active'||l.disbursementMethod!=='momo'||!date(l.disbursedAt,asOf)||+l.disbursedAt!==+s.activatedAt||r.applicationStage!=='disbursed'||r.approvalStatus!=='disbursed')throw Error();
   code='settlement_economics_mismatch';
   const p=projectExternalPayoutAccounting({claim:c,review:v,loan:{...l,status:'approved',disbursedAt:null},observations:r.observations,reviewedFeeLimitP:0,statement:{reference:s.statementReference,providerReference:c.providerReference,networkReference:s.networkReference,clientReference:c.clientReference,currency:'GHS',direction:'debit',debitP:s.amountP,feeP:0,payloadHash:s.statementHash}});
   if(p.sourceHash!==s.sourceHash||p.principalP!==s.amountP||p.contractFeeP!==0||p.providerFeeP!==0)throw Error();
   code='settlement_journal_mismatch';
   if(!j||j.entryNo!==s.journalEntryNo||j.source!=='synthetic_external_loan_payout:'+c.id||j.postedByUserId!==s.postedBy||!date(j.date,asOf)||JSON.stringify(j.lines.map(key).sort())!==JSON.stringify(p.lines.map(key).sort()))throw Error();
   code='settlement_audit_mismatch';
   if(r.audit.length!==1)throw Error();
   const a=r.audit[0],d=JSON.parse(a.detail??'null');
   if(a.actorId!==s.postedBy||a.actorRole!=='accountant'||a.entityId!==l.id||!date(a.createdAt,asOf)||d?.receiptId!==s.id||d.sourceHash!==s.sourceHash||d.journal!==s.journalEntryNo||d.scope!=='fixture_only')throw Error();
   counts.matchedSyntheticSettlements++;matchedPrincipalP+=s.amountP;
  }catch{counts.exceptions++;if(issues.length<200)issues.push({claimId:c.id,code});}
 }
 return {scope:'synthetic_external_payout_reconciliation_only' as const,authorization:'not_authorized' as const,counts,matchedPrincipalP,issues,issuesTruncated:counts.exceptions>issues.length};
}
