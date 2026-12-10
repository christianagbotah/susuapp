import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma,toGhs} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {dueDate,validateLoanQuote,type LoanQuote} from '../loans/loan-quote';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {bindSyntheticPayout,type SandboxPayoutConfig} from './hubtel-sandbox-payout-client';
import type {PayoutStatusTerms} from './hubtel-payout-status';
import {projectExternalPayoutAccounting} from './external-payout-accounting';
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000};
type Statement=Parameters<typeof projectExternalPayoutAccounting>[0]['statement'];
// Only disposable CI fixtures with zero origination AND provider fee are allowed.
// The supplied statement is synthetic and not a real authenticated bank receipt.
export async function settleSyntheticZeroFeePayout(t:PayoutStatusTerms,actorId:string,c:SandboxPayoutConfig,raw:string){
 if(!paymentRehearsalAllowed(process.env)||!t||t.providerReference!==null||t.maxFeeP!==0||typeof raw!=='string'||Buffer.byteLength(raw)>8192)throw Error('Zero-fee disposable settlement rehearsal required');
 const data=JSON.parse(raw);
 if(!data||data.fixture!=='isusu-external-payout-statement-v1'||typeof data!=='object'||Array.isArray(data))throw Error('Synthetic statement fixture required');
 const statement:Statement={reference:data.reference,providerReference:data.providerReference,networkReference:data.networkReference,clientReference:data.clientReference,currency:data.currency,direction:data.direction,debitP:data.debitP,feeP:data.feeP,payloadHash:createHash('sha256').update(raw).digest('hex')};
 const binding=bindSyntheticPayout(t,c);
 return prisma.$transaction(async tx=>{
  const claim=await tx.loanExternalPayoutClaim.findUniqueOrThrow({where:{loanId:t.loanId},include:{review:true,loan:true,syntheticSettlement:true,statusObservations:{orderBy:{id:'asc'},take:101}}});
  const r=claim.review,l=claim.loan,prior=claim.syntheticSettlement,actor=await tx.user.findUnique({where:{id:actorId}});
  if(!actor||actor.role!=='accountant'||claim.claimedBy!==actorId||r.reviewedBy!==actorId||r.preparedBy===actorId||
   claim.claimHash!==binding.claimHash||claim.reviewId!==t.reviewId||claim.clientReference!==t.clientReference||
   r.quoteHash!==t.quoteHash||r.approvalId!==t.approvalId||r.appraisalId!==t.appraisalId||r.amountP!==t.amountP)
   throw Error('Original independently reviewed claim required');
  if(!l.quoteJson)throw Error('Loan quote required');
  const q=JSON.parse(l.quoteJson) as LoanQuote;validateLoanQuote(q);
  if(q.feeP!==0||q.netP!==q.principalP||statement.feeP!==0||l.totalPaidP!==0)throw Error('Fee-bearing loans are excluded from rehearsal');
  if(prior&&(l.status!=='active'||(!l.disbursedAt||+l.disbursedAt!==+prior.activatedAt)))throw Error('Prior activation evidence differs');
  const p=projectExternalPayoutAccounting({claim,review:r,loan:prior?{...l,status:'approved',disbursedAt:null}:l,observations:claim.statusObservations,statement,reviewedFeeLimitP:0});
  if(p.providerFeeP!==0||p.contractFeeP!==0||p.lines.length!==2)throw Error('Zero-fee accounting required');
  if(prior){
   if(prior.sourceHash!==p.sourceHash||prior.statementHash!==statement.payloadHash||prior.statementReference!==statement.reference||prior.amountP!==p.principalP||prior.networkReference!==statement.networkReference||prior.postedBy!==actorId)throw Error('Prior settlement evidence differs');
   return {id:prior.id,journalEntryNo:prior.journalEntryNo,replayed:true,authorization:'not_authorized' as const};
  }
  const app=await tx.loanApplication.findUniqueOrThrow({where:{loanId:l.id},include:{approval:true,appraisals:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1}}});
  const a=app.appraisals[0],b=app.approval;
  if(!a||!b||a.id!==r.appraisalId||b.id!==r.approvalId||app.stage!=='approved'||app.applicantId!==l.applicantId||
   app.amountP!==q.principalP||app.tenorMonths!==q.term||b.status!=='approved'||b.loanId!==l.id||b.applicantId!==l.applicantId||
   b.amountP!==q.principalP||b.tenorMonths!==q.term||b.monthlyDeductionP!==q.installments[0].amountP||b.officerRecommendation!=='approve'||
   a.recommendation!=='approve'||a.recommendedAmountP!==null&&a.recommendedAmountP!==q.principalP)throw Error('Current approval differs');
  const scores=[a.character,a.capacity,a.capital,a.collateral,a.conditions],score=scores.reduce((s,x)=>s+x,0)*4;
  const grade=score>=80?'A':score>=70?'B':score>=60?'C':score>=50?'D':'E';
  if(scores.some(x=>!Number.isInteger(x)||x<1||x>5)||score!==b.appraisalScore||grade!==b.creditGrade)throw Error('Current appraisal differs');
  const start=new Date();
  const journal=await new JournalService().post(actor.name,'Synthetic zero-fee external loan payout','synthetic_external_loan_payout:'+claim.id,p.lines.map(x=>({account:x.account,debit:toGhs(x.debitP),credit:toGhs(x.creditP)})),actorId,tx);
  const receipt=await tx.loanExternalPayoutSettlement.create({data:{claimId:claim.id,statementReference:statement.reference,statementHash:statement.payloadHash,sourceHash:p.sourceHash,amountP:p.principalP,networkReference:statement.networkReference,postedBy:actorId,journalEntryNo:journal.entryNo,activatedAt:start}});
  const changed=await tx.loan.updateMany({where:{id:l.id,status:'approved',disbursedAt:null},data:{status:'active',disbursedAt:start,disbursementMethod:'momo',startDate:dueDate(start,0,q.unit),endDate:dueDate(start,q.term,q.unit),nextPaymentDate:dueDate(start,1,q.unit),remainingBalanceP:q.totalDueP}});
  if(changed.count!==1)throw Error('Loan already processed');
  const ar=await tx.loanApplication.updateMany({where:{id:app.id,stage:'approved'},data:{stage:'disbursed'}});
  const br=await tx.loanApprovalRequest.updateMany({where:{id:b.id,status:'approved'},data:{status:'disbursed'}});
  if(ar.count!==1||br.count!==1)throw Error('Approval state changed');
  await tx.auditLog.create({data:{actorId,actorName:actor.name,actorRole:'accountant',action:'loan.synthetic.external_settlement',entityType:'loan',entityId:l.id,detail:JSON.stringify({receiptId:receipt.id,sourceHash:p.sourceHash,journal:journal.entryNo,scope:'fixture_only'})}});
  return {id:receipt.id,journalEntryNo:journal.entryNo,replayed:false,authorization:'not_authorized' as const};
 },opts);
}
