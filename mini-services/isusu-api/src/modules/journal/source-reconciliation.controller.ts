import {BadRequestException,Controller,Get,Header,UseGuards} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {reconcileSources,SOURCES} from './source-reconciliation';
const LIMIT=2000;
@Controller('journal/source-reconciliation') @UseGuards(JwtAuthGuard,RolesGuard) @Roles('accountant','admin','compliance_officer')
export class SourceReconciliationController{
 @Get() @Header('Cache-Control','no-store')
 async report(){
  try{return await prisma.$transaction(async tx=>{
   const savings=await tx.individualSavingsReceipt.findMany({take:LIMIT+1,orderBy:{id:'asc'}});
   const transfers=await tx.internalTransferReceipt.findMany({take:LIMIT+1,orderBy:{id:'asc'}});
   const cash=await tx.cashCollection.findMany({take:LIMIT+1,orderBy:{id:'asc'}});
   const repayments=await tx.loanRepayment.findMany({take:LIMIT+1,orderBy:{id:'asc'},include:{loan:{select:{applicantId:true}}}});
   if([savings,transfers,cash,repayments].some(r=>r.length>LIMIT))throw Error('Receipt limit');
   const journals=await tx.journalEntry.findMany({where:{source:{in:[...SOURCES]}},take:4*LIMIT+1,orderBy:{entryNo:'asc'},select:{entryNo:true,source:true,postedByUserId:true,lines:{take:4,select:{account:true,debitP:true,creditP:true,memo:true}}}});
   const transactions=await tx.txn.findMany({where:{OR:[{type:{in:['individual_savings_save','individual_savings_release','internal_transfer_received','loan_repayment']}},{reference:{startsWith:'SAV-'}},{reference:{startsWith:'TRF-'}},{reference:{startsWith:'COL-'}},{reference:{startsWith:'REPAY-'}},{category:'Cash collection'},{category:'Internal transfer'},{category:'Individual savings'}]},take:5*LIMIT+1,orderBy:{reference:'asc'},select:{reference:true,userId:true,type:true,amountP:true,currency:true,status:true,balanceAfterP:true}});
   if(journals.length>4*LIMIT||transactions.length>5*LIMIT)throw Error('Linked record limit');
   // Report any reversed operational journal instead of implying that an intact original is still authoritative.
   const reversals=await tx.journalEntry.findMany({where:{source:{startsWith:'reversal:'}},take:4*LIMIT+1,select:{source:true,entryNo:true}});
   if(reversals.length>4*LIMIT)throw Error('Reversal evidence limit');
   const report=reconcileSources({savings,transfers,cash,repayments,journals,transactions});
   const scoped=new Set(journals.map(j=>j.entryNo));const related=reversals.filter(r=>r.source&&scoped.has(r.source.slice('reversal:'.length)));
   const issues=[...report.issues,...related.map(r=>({kind:'journal',reference:r.entryNo,code:'operational_reversal_requires_review'}))].slice(0,200);
   const issueCount=report.issueCount+related.length;
   return {...report,coverage:issueCount?'exceptions':report.coverage,issues,issueCount,issuesTruncated:issueCount>issues.length,asOf:new Date().toISOString()};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new BadRequestException('Complete scoped source evidence unavailable; no partial reconciliation returned');}
 }
}
