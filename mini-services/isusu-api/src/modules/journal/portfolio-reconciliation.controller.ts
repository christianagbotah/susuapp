import {BadRequestException,Controller,Get,Header,UseGuards} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {scanJournalTrialBalance} from './trial-balance';
import {accountMappingCoverage} from './account-mapping';
import {readVerifiedRepaymentHistory} from '../loans/repayment-history-store';
import {portfolioReconciliation} from './portfolio-reconciliation';
const sources=['susu_contribution','susu_payout','loan_disbursement','loan_repayment'];
@Controller('journal/portfolio-reconciliation') @UseGuards(JwtAuthGuard,RolesGuard) @Roles('accountant','admin','compliance_officer')
export class PortfolioReconciliationController{
 @Get() @Header('Cache-Control','no-store')
 async report(){try{return await prisma.$transaction(async tx=>{
 const asOf=new Date(),end=new Date(+asOf+1);
 const groups=await tx.susuGroup.findMany({take:2001,select:{id:true,contributionFrequency:true}});
 const contributions=await tx.contribution.findMany({take:5001});
 const payouts=await tx.susuPayoutReceipt.findMany({take:2001,include:{draft:{select:{id:true,groupId:true,round:true,amountP:true,beneficiaryId:true,status:true,preparedBy:true,reviewedBy:true}}}});
 const loans=await tx.loan.findMany({where:{OR:[{status:{in:['active','defaulted','repaid']}},{disbursedAt:{not:null}}]},take:501});
 const receipts=await tx.loanRepayment.findMany({take:5001});
 const audits=await tx.auditLog.findMany({where:{action:'loan.disburse',entityType:'loan'},take:501,select:{entityId:true,actorId:true,detail:true}});
 const journals=await tx.journalEntry.findMany({where:{source:{in:sources}},take:12001,select:{entryNo:true,source:true,postedByUserId:true,lines:{take:4,select:{account:true,debitP:true,creditP:true}}}});
 const transactions=await tx.txn.findMany({where:{OR:[{type:{in:[...sources,'loan_repayment_reversal']}},{reference:{startsWith:'SUSU-'}},{reference:{startsWith:'LOAN-'}},{reference:{startsWith:'REPAY-'}},{reference:{startsWith:'REV-REPAY-'}}]},take:12001,select:{reference:true,userId:true,type:true,status:true,currency:true,amountP:true,date:true}});
 const wallets=await tx.wallet.findMany({where:{type:'savings'},take:10001,select:{id:true,userId:true,currency:true,status:true,balanceP:true,user:{select:{role:true}}}});
 if(groups.length>2000||contributions.length>5000||payouts.length>2000||loans.length>500||receipts.length>5000||audits.length>500||journals.length>12000||transactions.length>12000||wallets.length>10000)throw Error('Complete evidence limit exceeded');
 const pairs=new Set<string>();let individualSavingsP=0,invalidSavingsWallets=0;
 for(const w of wallets){if(w.currency!=='GHS'||w.user.role!=='customer'||!['active','frozen','closed'].includes(w.status)||!Number.isSafeInteger(w.balanceP)||w.balanceP<0||pairs.has(w.userId)){invalidSavingsWallets++;continue;}pairs.add(w.userId);individualSavingsP+=w.balanceP;if(!Number.isSafeInteger(individualSavingsP))throw Error('Savings arithmetic limit');}
 const byLoan=new Map<string,typeof receipts>();for(const r of receipts){const rows=byLoan.get(r.loanId)??[];rows.push(r);byLoan.set(r.loanId,rows);}
 const where={date:{lt:end}};if(await tx.journalEntry.count({where:{date:{gte:end}}}))throw Error('Future journal evidence');
 const count=await tx.journalEntry.count({where});
 const report=await scanJournalTrialBalance(count,(after,take)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,lines:{take:101,select:{account:true,debitP:true,creditP:true}}}}),new Date('1970-01-01T00:00:00Z'),end);
 const mapping=accountMappingCoverage(report.accounts);
 const correctionLinks=await tx.loanRepaymentReversal.findMany({take:5001});if(correctionLinks.length>5000)throw Error('Repayment reversal limit');
 const verifiedJ=new Set<string>(),verifiedT=new Set<string>();let invalidReversals=0;
 const loanRows=[];
 for(const l of loans){const row={...l,repayments:byLoan.get(l.id)??[]},own=correctionLinks.filter(c=>c.loanId===l.id);
  if(!own.length){loanRows.push(row);continue;}
  try{const h=await readVerifiedRepaymentHistory(tx,row,asOf,own);for(const c of h.links){verifiedJ.add(c.journalEntryNo);verifiedT.add(c.transactionRef);}loanRows.push({...row,effectiveRepayments:h.receipts});}
  catch{invalidReversals+=own.length;loanRows.push({...row,repaymentHistoryInvalid:true});}
 }
 invalidReversals+=correctionLinks.filter(c=>!loans.some(l=>l.id===c.loanId)).length;
 const result=portfolioReconciliation({groups,contributions,payouts,loans:loanRows,audits,transactions:transactions.filter(t=>!verifiedT.has(t.reference)),journals,individualSavingsP,invalidSavingsWallets,accounts:report.accounts,unresolvedLabels:mapping.conflicting+mapping.unmapped},asOf);
 const loanIds=new Set(loans.map(l=>l.id)),journalIds=new Set(journals.map(j=>j.entryNo));
 const orphanReceipts=receipts.filter(r=>!loanIds.has(r.loanId)).length,orphanAudits=audits.filter(a=>!loanIds.has(a.entityId)).length;
 const reversals=await tx.journalEntry.findMany({where:{source:{startsWith:'reversal:'}},take:20001,select:{source:true,entryNo:true}});if(reversals.length>20000)throw Error('Reversal evidence limit');
 const reversed=reversals.filter(r=>r.source&&journalIds.has(r.source.slice(9))&&!verifiedJ.has(r.entryNo)).length;
 const issues={...result.issues};if(orphanReceipts)issues.unlinked_loan_receipts=orphanReceipts;if(orphanAudits)issues.unlinked_disbursement_audits=orphanAudits;if(reversed)issues.operational_reversals=reversed;if(invalidReversals)issues.repayment_reversal_unverified=invalidReversals;
 return {...result,verifiedRepaymentReversals:verifiedJ.size,issues,coverage:Object.keys(issues).length?'incomplete':result.coverage,asOf:asOf.toISOString(),journalEntryCount:report.entryCount};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:15000});}catch{throw new BadRequestException('Complete portfolio control evidence unavailable; no partial report returned');}}
}
