import {BadRequestException,Controller,Get,Header,UseGuards} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {readVerifiedRepaymentHistory} from '../loans/repayment-history-store';
import {transferCorrectionSource} from '../transactions/transfer-correction';
import {savingsCorrectionSource} from '../wallets/savings-correction';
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
   const transactions=await tx.txn.findMany({where:{OR:[{type:{in:['individual_savings_save','individual_savings_release','internal_transfer_received','loan_repayment','loan_repayment_reversal']}},{reference:{startsWith:'SAV-'}},{reference:{startsWith:'TRF-'}},{reference:{startsWith:'COL-'}},{reference:{startsWith:'REPAY-'}},{reference:{startsWith:'REV-REPAY-'}},{category:'Cash collection'},{category:'Internal transfer'},{category:'Individual savings'}]},take:5*LIMIT+1,orderBy:{reference:'asc'},select:{reference:true,userId:true,type:true,amountP:true,currency:true,status:true,balanceAfterP:true}});
   if(journals.length>4*LIMIT||transactions.length>5*LIMIT)throw Error('Linked record limit');
   // Report any reversed operational journal instead of implying that an intact original is still authoritative.
   const reversals=await tx.journalEntry.findMany({where:{source:{startsWith:'reversal:'}},take:4*LIMIT+1,select:{source:true,entryNo:true}});
   if(reversals.length>4*LIMIT)throw Error('Reversal evidence limit');
   const corrections=await tx.savingsCorrection.findMany({where:{status:'posted'},take:LIMIT+1});
   if(corrections.length>LIMIT)throw Error('Correction evidence limit');
   const audits=await tx.auditLog.findMany({where:{entityType:'savings_correction',action:'savings.correction.posted',entityId:{in:corrections.map(c=>c.id)}},take:LIMIT+1});
   if(audits.length>LIMIT)throw Error('Correction audit limit');
   const receipts=new Map(savings.map(r=>[r.id,r])),journalMap=new Map(journals.map(j=>[j.entryNo,j])),txnMap=new Map(transactions.map(t=>[t.reference,t]));
   const savingsCorrections=corrections.map(c=>{
    let sourceMatched=false;
    try{const o=receipts.get(c.originalReceiptId),j=o&&journalMap.get(o.journalEntryNo),t=o&&txnMap.get(o.reference),aa=audits.filter(a=>a.entityId===c.id);
     const d=aa.length===1?JSON.parse(aa[0].detail??'null'):null;
     sourceMatched=!!o&&!!j&&!!t&&aa.length===1&&aa[0].actorRole==='accountant'&&aa[0].actorId===c.reviewedBy&&d?.original===c.originalReceiptId&&d?.reversal===c.reversalReceiptId&&savingsCorrectionSource(o,j,t).sourceHash===c.sourceHash;
    }catch{}
    return {...c,sourceMatched};
   });
   const transferLinks=await tx.transferCorrection.findMany({where:{status:'posted'},take:LIMIT+1});
   if(transferLinks.length>LIMIT)throw Error('Transfer correction limit');
   const transferAudits=await tx.auditLog.findMany({where:{entityType:'transfer_correction',action:'transfer.correction.posted',entityId:{in:transferLinks.map(c=>c.id)}},take:LIMIT+1});
   if(transferAudits.length>LIMIT)throw Error('Transfer correction audit limit');
   const transferReceipts=new Map(transfers.map(r=>[r.id,r]));
   const transferCorrections=transferLinks.map(c=>{
    let sourceMatched=false;
    try{const o=transferReceipts.get(c.originalReceiptId),j=o&&journalMap.get(o.journalEntryNo),t=o&&txnMap.get(o.reference),credit=o&&txnMap.get(o.reference+'-C'),aa=transferAudits.filter(a=>a.entityId===c.id);
     const d=aa.length===1?JSON.parse(aa[0].detail??'null'):null;
     sourceMatched=!!o&&!!j&&!!t&&!!credit&&aa.length===1&&aa[0].actorRole==='accountant'&&aa[0].actorId===c.reviewedBy&&d?.original===c.originalReceiptId&&d?.reversal===c.reversalReceiptId&&transferCorrectionSource(o,j,t,credit).sourceHash===c.sourceHash;
    }catch{}
    return {...c,sourceMatched};
   });
   const repaymentLinks=await tx.loanRepaymentReversal.findMany({take:LIMIT+1});if(repaymentLinks.length>LIMIT)throw Error('Repayment reversal limit');
   const verifiedReversalJournals=new Set<string>(),verifiedReversalTransactions=new Set<string>();let invalidRepaymentReversals=0;
   for(const loanId of new Set(repaymentLinks.map(c=>c.loanId))){
    const own=repaymentLinks.filter(c=>c.loanId===loanId);
    try{const l=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{take:LIMIT+1}}});if(!l||l.repayments.length>LIMIT)throw Error();
     const h=await readVerifiedRepaymentHistory(tx,l,new Date(),own);for(const c of h.links){verifiedReversalJournals.add(c.journalEntryNo);verifiedReversalTransactions.add(c.transactionRef);}
    }catch{invalidRepaymentReversals+=own.length;}
   }
   const report=reconcileSources({savings,savingsCorrections,transfers,transferCorrections,cash,repayments,journals,transactions:transactions.filter(t=>!verifiedReversalTransactions.has(t.reference))});
   const scoped=new Set(journals.map(j=>j.entryNo));const related=reversals.filter(r=>r.source&&scoped.has(r.source.slice('reversal:'.length))&&!verifiedReversalJournals.has(r.entryNo));
   const issues=[...report.issues,...related.map(r=>({kind:'journal',reference:r.entryNo,code:'operational_reversal_requires_review'})),...(invalidRepaymentReversals?[{kind:'repayments',reference:'correction history',code:'repayment_reversal_unverified'}]:[])].slice(0,200);
   const issueCount=report.issueCount+related.length+invalidRepaymentReversals;
   return {...report,verifiedRepaymentReversals:verifiedReversalJournals.size,coverage:issueCount?'exceptions':report.coverage,issues,issueCount,issuesTruncated:issueCount>issues.length,asOf:new Date().toISOString()};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new BadRequestException('Complete scoped source evidence unavailable; no partial reconciliation returned');}
 }
}
