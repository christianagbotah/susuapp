import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsInt,IsString,Matches,Max,Min} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {JwtPayload} from '../../data/types';
import {refundCapacity,refundReasons} from './refund-review-policy';
class PrepareRefundDto {
 @IsString() @Matches(/^[A-Z0-9-]{8,48}$/) reference:string;
 @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/) requestId:string;
 @IsInt() @Min(1) @Max(2147483647) amountP:number;
 @IsIn([...refundReasons]) reasonCode:string;
}
class RefundDecisionDto {@IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';}
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000};
const denied='not_authorized' as const;
const projection={id:true,requestId:true,amountP:true,reasonCode:true,status:true,createdAt:true,reviewedAt:true,decisionCode:true,paymentIntent:{select:{reference:true,mode:true,provider:true}}} as const;
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028','P2004'].includes(e.code))throw new ConflictException('Refund review not confirmed; reload and retry identical request');throw e;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,id:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'payment_refund_review',entityId:id,detail:'Recorded refund review only; no funds or posting authorized'}});}
@Controller('integrations/payments/refund-reviews') @UseGuards(JwtAuthGuard,RolesGuard)
export class RefundReviewController {
 @Get() @Header('Cache-Control','no-store') @Roles('admin','accountant')
 async list(){const rows=await prisma.paymentRefundReview.findMany({take:501,orderBy:[{createdAt:'desc'},{id:'desc'}],select:projection});if(rows.length>500)throw new ConflictException('Refund review history exceeds supported bound');return {scope:'recorded_refund_review_only',authorization:denied,rows};}
 @Post() @Header('Cache-Control','no-store') @Roles('admin')
 async prepare(@CurrentUser() user:JwtPayload,@Body() dto:PrepareRefundDto){
  try{return await prisma.$transaction(async tx=>{
   const actor=await tx.user.findUnique({where:{id:user.sub},select:{role:true}});if(actor?.role!=='admin')throw new ForbiddenException('Administrator required');
   const prior=await tx.paymentRefundReview.findUnique({where:{requestId:dto.requestId},include:{paymentIntent:{select:{reference:true}}}});
   if(prior){if(prior.preparedBy!==user.sub||prior.paymentIntent.reference!==dto.reference||prior.amountP!==dto.amountP||prior.reasonCode!==dto.reasonCode)throw new ConflictException('Request ID already used with different terms');return {id:prior.id,status:prior.status,replayed:true,authorization:denied};}
   const i=await tx.paymentIntent.findUnique({where:{reference:dto.reference},include:{settlement:true}});
   if(!i||i.status!=='success'||i.purpose!=='wallet_deposit'||i.direction!=='collection'||i.currency!=='GHS'||!i.settledAt||!i.settlement||i.settlement.amountP!==i.amountP||i.settlement.userId!==i.userId||i.settlement.walletId!==i.walletId)throw new BadRequestException('Recorded settled wallet collection required');
   const proposals=await tx.paymentRefundReview.findMany({where:{paymentIntentId:i.id},take:501,select:{amountP:true,status:true}});
   try{refundCapacity(i.amountP,proposals,dto.amountP);}catch{throw new ConflictException('Refund review exceeds available recorded capacity');}
   const r=await tx.paymentRefundReview.create({data:{paymentIntentId:i.id,requestId:dto.requestId,amountP:dto.amountP,reasonCode:dto.reasonCode,preparedBy:user.sub}});
   await audit(tx,user,'payment.refund.prepare',r.id);return {id:r.id,status:r.status,replayed:false,authorization:denied};
  },opts);}catch(e){conflict(e);}
 }
 @Post(':id/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
 async review(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:RefundDecisionDto){
  try{return await prisma.$transaction(async tx=>{
   const actor=await tx.user.findUnique({where:{id:user.sub},select:{role:true}});if(actor?.role!=='accountant')throw new ForbiddenException('Independent accountant required');
   const r=await tx.paymentRefundReview.findUnique({where:{id}});
   if(!r)throw new NotFoundException('Refund review not found');if(r.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');
   if(r.status!=='pending'){if(r.reviewedBy===user.sub&&r.status===dto.decision)return {id:r.id,status:r.status,replayed:true,authorization:denied};throw new ConflictException('Refund review decision already recorded');}
   const changed=await tx.paymentRefundReview.updateMany({where:{id,status:'pending'},data:{status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),decisionCode:dto.decision==='reviewed'?'evidence_reviewed':'evidence_insufficient'}});
   if(changed.count!==1)throw new ConflictException('Refund review changed');
   await audit(tx,user,'payment.refund.review',id);return {id,status:dto.decision,replayed:false,authorization:denied};
  },opts);}catch(e){conflict(e);}
 }
}
