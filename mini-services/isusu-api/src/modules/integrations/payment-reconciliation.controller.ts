import {Controller,Get,Header,UseGuards,ServiceUnavailableException,BadRequestException,Query} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {recordedWalletPayments} from './customer-payment-history';
import {paymentReconciliationEvidence,PAYMENT_EVIDENCE_LIMIT,PAYMENT_EVENT_LIMIT} from './payment-reconciliation-evidence';
@Controller('integrations/payments') @UseGuards(JwtAuthGuard,RolesGuard)
export class PaymentReconciliationController {
 @Get('my-wallet-payments') @Header('Cache-Control','no-store') @Roles('customer')
 async myWalletPayments(@CurrentUser('sub') owner:string,@Query('limit') raw?:string){
  if(raw!==undefined&&(typeof raw!=='string'||!/^([1-9][0-9]{0,2})$/.test(raw)||Number(raw)>100))throw new BadRequestException('History limit must be an integer from 1 to 100');
  const limit=raw===undefined?50:Number(raw);
  try{return await prisma.$transaction(async tx=>{
   const asOf=new Date();
   const rows=await tx.paymentIntent.findMany({where:{userId:owner,purpose:'wallet_deposit',createdAt:{lte:asOf}},orderBy:[{createdAt:'desc'},{id:'desc'}],take:limit+1,select:{reference:true,userId:true,provider:true,mode:true,direction:true,purpose:true,status:true,amountP:true,feeP:true,totalP:true,currency:true,createdAt:true,settledAt:true,walletId:true,settlement:{select:{userId:true,walletId:true,amountP:true,feeP:true,totalP:true,txnReference:true}}}});
   return recordedWalletPayments(rows,owner,asOf,limit);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new ServiceUnavailableException('Recorded wallet payment history unavailable');}
 }
 @Get('reconciliation-evidence') @Header('Cache-Control','no-store') @Roles('admin','accountant')
 async evidence(){
  try{return await prisma.$transaction(async tx=>{
   const asOf=new Date(),count=await tx.paymentIntent.count();
   if(count>PAYMENT_EVIDENCE_LIMIT)throw Error('Evidence exceeds bound');
   const rows=await tx.paymentIntent.findMany({orderBy:{id:'asc'},take:PAYMENT_EVIDENCE_LIMIT+1,select:{
    id:true,reference:true,clientReference:true,provider:true,providerReference:true,mode:true,direction:true,purpose:true,status:true,userId:true,walletId:true,amountP:true,feeP:true,totalP:true,currency:true,settledAt:true,
    paystackCallback:{select:{paymentIntentId:true,clientReference:true,amountP:true,currency:true,payloadHash:true,receivedAt:true}},
    events:{take:PAYMENT_EVENT_LIMIT+1,orderBy:{id:'asc'},select:{provider:true,clientReference:true,providerReference:true,providerStatus:true,providerAmountP:true,providerCurrency:true,signatureStatus:true,statusCheckStatus:true,processedAt:true,attempts:true}},
    settlement:{select:{userId:true,walletId:true,amountP:true,feeP:true,totalP:true,txn:{select:{userId:true,type:true,status:true,amountP:true,currency:true}},journalEntry:{select:{source:true,lines:{take:3,select:{account:true,debitP:true,creditP:true}}}}}}
   }});
   if(rows.length!==count)throw Error('Incomplete evidence');
   return paymentReconciliationEvidence(rows,asOf);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new ServiceUnavailableException('Complete recorded payment evidence unavailable');}
 }
}
