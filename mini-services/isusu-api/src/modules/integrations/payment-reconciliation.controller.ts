import {Controller,Get,Header,UseGuards,ServiceUnavailableException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {paymentReconciliationEvidence,PAYMENT_EVIDENCE_LIMIT,PAYMENT_EVENT_LIMIT} from './payment-reconciliation-evidence';
@Controller('integrations/payments') @UseGuards(JwtAuthGuard,RolesGuard)
export class PaymentReconciliationController {
 @Get('reconciliation-evidence') @Header('Cache-Control','no-store') @Roles('admin','accountant')
 async evidence(){
  try{return await prisma.$transaction(async tx=>{
   const asOf=new Date(),count=await tx.paymentIntent.count();
   if(count>PAYMENT_EVIDENCE_LIMIT)throw Error('Evidence exceeds bound');
   const rows=await tx.paymentIntent.findMany({orderBy:{id:'asc'},take:PAYMENT_EVIDENCE_LIMIT+1,select:{
    id:true,reference:true,clientReference:true,provider:true,providerReference:true,mode:true,direction:true,purpose:true,status:true,userId:true,walletId:true,amountP:true,feeP:true,totalP:true,currency:true,settledAt:true,
    events:{take:PAYMENT_EVENT_LIMIT+1,orderBy:{id:'asc'},select:{provider:true,clientReference:true,providerReference:true,providerStatus:true,providerAmountP:true,providerCurrency:true,signatureStatus:true,statusCheckStatus:true,processedAt:true,attempts:true}},
    settlement:{select:{userId:true,walletId:true,amountP:true,feeP:true,totalP:true,txn:{select:{userId:true,type:true,status:true,amountP:true,currency:true}},journalEntry:{select:{source:true,lines:{take:3,select:{account:true,debitP:true,creditP:true}}}}}}
   }});
   if(rows.length!==count)throw Error('Incomplete evidence');
   return paymentReconciliationEvidence(rows,asOf);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new ServiceUnavailableException('Complete recorded payment evidence unavailable');}
 }
}
