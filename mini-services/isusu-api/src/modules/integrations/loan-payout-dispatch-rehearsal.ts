import {createHash} from 'node:crypto';
import {prisma} from '../../data/persistence';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {claimSyntheticLoanPayout,bindSyntheticLoanPayoutAcknowledgement} from './loan-payout-claim-rehearsal';
import {bindSyntheticPayout,initiateSyntheticHubtelPayout,lookupSyntheticPayoutRecipient,querySyntheticHubtelPayoutStatus,validateSyntheticPayoutDispatch,type SandboxPayoutConfig,type SandboxRecipient} from './hubtel-sandbox-payout-client';
import type {PayoutStatusTerms} from './hubtel-payout-status';

type Destination=Awaited<ReturnType<typeof lookupSyntheticPayoutRecipient>>;
const noAuthority='not_authorized' as const;
function guard(transport:typeof fetch){
 if(!paymentRehearsalAllowed(process.env)||typeof transport!=='function'||transport===globalThis.fetch)
  throw Error('Disposable payment rehearsal and explicit fixture transport required');
}
async function reviewedSource(t:PayoutStatusTerms,actorId:string){
 const [r,loan,actor]=await Promise.all([
  prisma.loanExternalPayoutReview.findUnique({where:{id:t.reviewId}}),
  prisma.loan.findUnique({where:{id:t.loanId}}),
  prisma.user.findUnique({where:{id:actorId},select:{role:true}}),
 ]);
 if(!r||!loan||loan.status!=='approved'||loan.disbursedAt||!loan.quoteJson||
  r.loanId!==loan.id||r.status!=='reviewed'||r.channel!=='momo'||r.reviewedBy!==actorId||
  r.preparedBy===actorId||actor?.role!=='accountant'||r.amountP!==t.amountP||
  r.quoteHash!==t.quoteHash||r.approvalId!==t.approvalId||r.appraisalId!==t.appraisalId||
  createHash('sha256').update(loan.quoteJson).digest('hex')!==t.quoteHash)
  throw Error('Original independent reviewed loan terms required');
 return loan;
}
function originalTerms(t:PayoutStatusTerms){
 if(!t||t.providerReference!==null)throw Error('Supply original terms; reference is read from durable evidence');
 return t;
}
// The new claim commits BEFORE fixture POST. Unknown outcomes are never sent again.
// No controller, scheduler, real transport default, wallet or journal posting.
export async function rehearseClaimedHubtelPayout(t:PayoutStatusTerms,actorId:string,r:SandboxRecipient,d:Destination,c:SandboxPayoutConfig,transport:typeof fetch){
 guard(transport);
 originalTerms(t);
 const binding=bindSyntheticPayout(t,c);
 validateSyntheticPayoutDispatch(t,r,d,c,binding);
 const loan=await reviewedSource(t,actorId);
 if(r.applicantId!==loan.applicantId)throw Error('Original borrower required');
 const claim=await claimSyntheticLoanPayout({loanId:t.loanId,reviewId:t.reviewId,actorId,clientReference:t.clientReference,claimHash:binding.claimHash});
 if(!claim.created)return {outcome:'not_dispatched' as const,claimId:claim.id,authorization:noAuthority};
 const result=await initiateSyntheticHubtelPayout(t,r,d,c,binding,transport);
 if(result.outcome!=='accepted'||!result.providerReference)return {outcome:'unknown' as const,claimId:claim.id,authorization:noAuthority};
 // If this write fails after a POST, the committed claim still prevents replay.
 await bindSyntheticLoanPayoutAcknowledgement(claim.id,binding.claimHash,result.providerReference);
 return {outcome:'accepted' as const,claimId:claim.id,authorization:noAuthority};
}
// Independent GET only. Callers must retain the original terms, not reconstruct
// or replace them from callback payloads. Missing currency remains non-authoritative.
export async function recoverClaimedHubtelPayout(t:PayoutStatusTerms,actorId:string,c:SandboxPayoutConfig,transport:typeof fetch){
 guard(transport);
 originalTerms(t);
 const binding=bindSyntheticPayout(t,c);
 await reviewedSource(t,actorId);
 const claim=await prisma.loanExternalPayoutClaim.findUnique({where:{loanId:t.loanId}});
 if(!claim||claim.reviewId!==t.reviewId||claim.claimedBy!==actorId||claim.claimHash!==binding.claimHash||
  claim.clientReference!==t.clientReference)throw Error('Original durable payout claim required');
 const proof=await querySyntheticHubtelPayoutStatus({...t,providerReference:claim.providerReference},c,binding,transport);
 await bindSyntheticLoanPayoutAcknowledgement(claim.id,binding.claimHash,proof.providerReference);
 return {claimId:claim.id,proof,authorization:noAuthority};
}
