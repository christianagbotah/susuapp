import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {prisma} from '../../data/persistence';import {quoteLoan} from '../loans/loan-quote';
import {paymentRehearsalAllowed} from './payment-settlement-rehearsal';
import {claimSyntheticLoanPayout,bindSyntheticLoanPayoutAcknowledgement} from './loan-payout-claim-rehearsal';
test('durable external payout claim is once-only, immutable and blocks competing loan activation',async()=>{
 assert.ok(paymentRehearsalAllowed(process.env));
 try{
 const customer=await prisma.user.findFirstOrThrow({where:{role:'customer'},orderBy:{id:'asc'}});
 const maker=await prisma.user.findFirstOrThrow({where:{role:'admin'},orderBy:{id:'asc'}});
 const checker=await prisma.user.findFirstOrThrow({where:{role:'accountant'},orderBy:{id:'asc'}});
 const q=quoteLoan(1000,10,0,1,'months'),quoteJson=JSON.stringify(q);
 const loan=await prisma.loan.create({data:{applicantId:customer.id,applicantName:'Synthetic borrower',applicantPhone:'233240000001',type:'personal',amountP:1000,interestRate:10,term:1,status:'approved',monthlyPaymentP:1100,remainingBalanceP:1100,purpose:'Synthetic claim',quoteJson}});
 const app=await prisma.loanApplication.create({data:{loanId:loan.id,applicantId:customer.id,applicantName:'Synthetic borrower',phone:'233240000001',productName:'Synthetic',amountP:1000,tenorMonths:1,purpose:'Synthetic claim',stage:'approved'}});
 const appraisal=await prisma.loanAppraisal.create({data:{applicationId:app.id,officerName:'Synthetic officer',recommendation:'approve'}});
 const approval=await prisma.loanApprovalRequest.create({data:{applicationId:app.id,loanId:loan.id,applicantName:'Synthetic borrower',applicantId:customer.id,productName:'Synthetic',amountP:1000,tenorMonths:1,interestRate:10,officerRecommendation:'approve',officerName:'Synthetic officer',appraisalScore:80,creditGrade:'A',status:'approved',purpose:'Synthetic claim',monthlyDeductionP:1100}});
 const review=await prisma.loanExternalPayoutReview.create({data:{loanId:loan.id,requestId:'qa-payout-claim-review-0001',revision:1,channel:'momo',amountP:q.netP,quoteHash:createHash('sha256').update(quoteJson).digest('hex'),approvalId:approval.id,appraisalId:appraisal.id,preparedBy:maker.id}});
 const t={loanId:loan.id,reviewId:review.id,actorId:checker.id,clientReference:'QACLAIM0001',claimHash:'b'.repeat(64)};
 await assert.rejects(claimSyntheticLoanPayout(t));
 await prisma.loanExternalPayoutReview.update({where:{id:review.id},data:{status:'reviewed',reviewedBy:checker.id,reviewedAt:new Date()}});
 await assert.rejects(claimSyntheticLoanPayout({...t,actorId:maker.id}));
 const race=await Promise.allSettled([claimSyntheticLoanPayout(t),claimSyntheticLoanPayout(t)]);
 assert.equal(race.filter(x=>x.status==='fulfilled'&&x.value.created).length,1);
 const replay=await claimSyntheticLoanPayout(t);assert.equal(replay.created,false);
 await assert.rejects(claimSyntheticLoanPayout({...t,clientReference:'OTHER'}));
 await assert.rejects(prisma.loanExternalPayoutClaim.update({where:{id:replay.id},data:{claimHash:'c'.repeat(64)}}));
 await assert.rejects(prisma.loanExternalPayoutClaim.delete({where:{id:replay.id}}));
 await assert.rejects(prisma.loan.update({where:{id:loan.id},data:{status:'active',disbursedAt:new Date()}}));
 await assert.rejects(bindSyntheticLoanPayoutAcknowledgement(replay.id,'c'.repeat(64),'qa-ack'));
 assert.equal((await bindSyntheticLoanPayoutAcknowledgement(replay.id,t.claimHash,'qa-ack')).replayed,false);
 assert.equal((await bindSyntheticLoanPayoutAcknowledgement(replay.id,t.claimHash,'qa-ack')).replayed,true);
 await assert.rejects(bindSyntheticLoanPayoutAcknowledgement(replay.id,t.claimHash,'qa-other'));
 assert.equal(await prisma.loanExternalPayoutClaim.count({where:{loanId:loan.id}}),1);
 assert.equal((await prisma.loan.findUniqueOrThrow({where:{id:loan.id}})).status,'approved');
 assert.equal(await prisma.paymentIntent.count({where:{loanId:loan.id}}),0);
 }finally{await prisma.$disconnect();}
});
