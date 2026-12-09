import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsInt,IsString,IsUUID,Max,MaxLength,Min,MinLength} from 'class-validator';
import {Prisma,type WalletWithdrawalReview} from '@prisma/client';
import {prisma,type Tx} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {withdrawalAmount,withdrawalDecision,withdrawalChannels} from './withdrawal-review';
class RequestDto {@IsUUID('4') requestId:string;@IsInt() @Min(1) @Max(2147483647) amountP:number;@IsIn([...withdrawalChannels]) channel:'momo'|'bank';}
class DecisionDto {@IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';@IsString() @MinLength(5) @MaxLength(500) note:string;}
const scope='wallet_withdrawal_review_only',authorization='not_authorized';
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:15000};
const view=(r:WalletWithdrawalReview)=>({id:r.id,requestId:r.requestId,userId:r.userId,channel:r.channel,amountP:r.amountP,status:r.status,createdAt:r.createdAt,reviewedAt:r.reviewedAt,reviewNote:r.reviewNote});
async function actor(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true}});if(!a||a.role!==role)throw new ForbiddenException('Current account role required');return a;}
async function wallet(tx:Tx,id:string){const rows=await tx.wallet.findMany({where:{userId:id,type:'main'},take:2,select:{id:true,balanceP:true,status:true,currency:true,user:{select:{role:true}}}});if(rows.length!==1||rows[0].status!=='active'||rows[0].currency!=='GHS'||rows[0].user.role!=='customer')throw new BadRequestException('Active owned main wallet required');return rows[0];}
async function audit(tx:Tx,u:{id:string;name:string;role:string},action:string,id:string){await tx.auditLog.create({data:{actorId:u.id,actorName:u.name,actorRole:u.role,action,entityType:'wallet_withdrawal_review',entityId:id,detail:'Review only; no reservation, debit, settlement or destination recorded'}});}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028','P2004'].includes(e.code))throw new ConflictException('Withdrawal review changed; refresh and retry identical request');throw e;}
@Controller('wallets/withdrawal-reviews') @UseGuards(JwtAuthGuard,RolesGuard)
export class WithdrawalReviewController{
 @Get() @Header('Cache-Control','no-store') @Roles('customer','admin','accountant')
 async list(@CurrentUser() u:JwtPayload){return prisma.$transaction(async tx=>{await actor(tx,u,u.role);const rows=await tx.walletWithdrawalReview.findMany({where:u.role==='customer'?{userId:u.sub}:{},orderBy:[{createdAt:'desc'},{id:'desc'}],take:201});if(rows.length>200)throw new ConflictException('Review history exceeds supported bound');return {scope,authorization,rows:rows.map(view)};},opts);}
 @Post() @Header('Cache-Control','no-store') @Roles('customer')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:RequestDto){try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'customer');const prior=await tx.walletWithdrawalReview.findUnique({where:{userId_requestId:{userId:a.id,requestId:dto.requestId}}});
 if(prior){if(prior.channel!==dto.channel||prior.amountP!==dto.amountP)throw new ConflictException('Request used with different terms');return {scope,authorization,record:view(prior),replayed:true};}
 const w=await wallet(tx,a.id);try{withdrawalAmount(w.balanceP,dto.amountP,dto.channel);}catch{throw new BadRequestException('Insufficient recorded main wallet balance');}
 if(await tx.walletWithdrawalReview.findFirst({where:{userId:a.id,status:'pending'}}))throw new ConflictException('Resolve the pending request before preparing another');
 const r=await tx.walletWithdrawalReview.create({data:{userId:a.id,walletId:w.id,requestId:dto.requestId,channel:dto.channel,amountP:dto.amountP}});
 await audit(tx,a,'wallet.withdrawal.prepare',r.id);return {scope,authorization,record:view(r),replayed:false};
 },opts);}catch(e){conflict(e);}}
 @Post(':id/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
 async decide(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:DecisionDto){const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Review note required');try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'accountant'),r=await tx.walletWithdrawalReview.findUnique({where:{id}});if(!r)throw new NotFoundException('Request not found');if(a.id===r.userId)throw new ForbiddenException('Independent review required');
 if(r.status!=='pending'){if(r.status===dto.decision&&r.reviewedBy===a.id&&r.reviewNote===note)return {scope,authorization,record:view(r),replayed:true};throw new ConflictException('Request already resolved');}
 if(dto.decision==='reviewed'){const w=await wallet(tx,r.userId);if(w.id!==r.walletId)throw new ConflictException('Wallet identity changed');try{withdrawalDecision(r.status,dto.decision,w.balanceP,r.amountP,r.channel);}catch{throw new ConflictException('Recorded funds changed; reject and request again');}}
 const data={status:dto.decision,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:note};const updated=await tx.walletWithdrawalReview.updateMany({where:{id,status:'pending'},data});if(updated.count!==1)throw new ConflictException('Request changed');
 await audit(tx,a,'wallet.withdrawal.'+dto.decision,id);return {scope,authorization,record:view({...r,...data}),replayed:false};
 },opts);}catch(e){conflict(e);}}
}
