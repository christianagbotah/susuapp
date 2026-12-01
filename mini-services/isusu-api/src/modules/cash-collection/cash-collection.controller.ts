import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsInt,IsString,IsUUID,Max,MaxLength,Min,MinLength} from 'class-validator';
import {Prisma,type CashCollection} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {prisma,toGhs,type Tx} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {Roles} from '../../common/decorators/roles.decorator';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {JwtPayload} from '../../data/types';
import {normalizedRecipient} from '../transactions/internal-transfer';
import {MAX_P} from '../wallets/individual-savings';
import {collectionDecision,creditedBalance} from './cash-collection';
class DeclareDto {@IsUUID('4') requestId:string;@IsString() @MaxLength(30) customerPhone:string;@IsInt() @Min(1) @Max(MAX_P) amountP:number;}
class CountDto {@IsIn(['accept','exception']) decision:'accept'|'exception';@IsInt() @Min(0) @Max(MAX_P) countedP:number;@IsString() @MinLength(5) @MaxLength(500) note:string;}
const view=(r:CashCollection)=>({id:r.id,requestId:r.requestId,reference:r.reference,customerName:r.customerName,agentId:r.agentId,branch:r.branch,amountP:r.amountP,state:r.state,countedP:r.countedP,reviewedBy:r.reviewedBy,reviewedAt:r.reviewedAt,reviewNote:r.reviewNote,journalEntryNo:r.journalEntryNo,createdAt:r.createdAt});
async function staff(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true,branch:true}});if(!a||a.role!==role||!a.branch)throw new ForbiddenException('Assigned branch and staff role required');return {...a,branch:a.branch};}
async function wallet(tx:Tx,id:string){const rows=await tx.wallet.findMany({where:{userId:id,type:'main'},take:2});if(rows.length!==1||rows[0].status!=='active'||rows[0].currency!=='GHS'||rows[0].balanceP<0)throw new BadRequestException('Customer main wallet unavailable');return rows[0];}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Collection not confirmed; reload records before retrying');throw e;}
@Controller('cash-collections') @UseGuards(JwtAuthGuard,RolesGuard)
export class CashCollectionController{
 constructor(private readonly journal:JournalService){}
 @Get() @Header('Cache-Control','no-store') @Roles('agent','teller')
 async list(@CurrentUser() u:JwtPayload){return prisma.$transaction(async tx=>{const actor=await staff(tx,u,u.role);const rows=await tx.cashCollection.findMany({where:{branch:actor.branch,...(u.role==='agent'?{agentId:actor.id}:{})},orderBy:[{createdAt:'desc'},{id:'desc'}],take:501});if(rows.length>500)throw new BadRequestException('Collection history exceeds supported page size');return {scope:'branch_cash_intake_only',branch:actor.branch,records:rows.map(view)};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
 @Post() @Roles('agent')
 async declare(@CurrentUser() u:JwtPayload,@Body() dto:DeclareDto){let phone:string;try{phone=normalizedRecipient(dto.customerPhone);}catch{throw new BadRequestException('Valid registered customer required');}try{return await prisma.$transaction(async tx=>{
 const actor=await staff(tx,u,'agent');const customer=await tx.user.findUnique({where:{phone},select:{id:true,name:true,role:true,branch:true}});if(!customer||customer.role!=='customer'||customer.branch!==actor.branch)throw new BadRequestException('Registered customer in assigned branch required');
 const old=await tx.cashCollection.findUnique({where:{agentId_requestId:{agentId:actor.id,requestId:dto.requestId}}});if(old){if(old.branch!==actor.branch||old.customerId!==customer.id||old.amountP!==dto.amountP)throw new ConflictException('Request already used with different terms');return {record:view(old),replayed:true};}
 await wallet(tx,customer.id);
 const r=await tx.cashCollection.create({data:{requestId:dto.requestId,reference:'COL-'+randomUUID(),branch:actor.branch,agentId:actor.id,customerId:customer.id,customerName:customer.name,amountP:dto.amountP}});
 await tx.auditLog.create({data:{actorId:actor.id,actorName:actor.name,actorRole:actor.role,action:'cash.collection.declare',entityType:'cash_collection',entityId:r.id,detail:'Pending cash declaration; no customer credit'}});
 return {record:view(r),replayed:false};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}}
 @Post(':id/count') @HttpCode(200) @Roles('teller')
 async count(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:CountDto){const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Count review note required');try{return await prisma.$transaction(async tx=>{
 const actor=await staff(tx,u,'teller');const r=await tx.cashCollection.findUnique({where:{id}});if(!r||r.branch!==actor.branch)throw new NotFoundException('Collection not found');if(r.agentId===actor.id)throw new ForbiddenException('Independent cash count required');
 let state:'accepted'|'exception';try{state=collectionDecision(r.amountP,dto.countedP,dto.decision==='accept');}catch{throw new BadRequestException('Exact counted amount required for acceptance');}
 if(r.state!=='pending'){if(r.state===state&&r.reviewedBy===actor.id&&r.countedP===dto.countedP&&r.reviewNote===note)return {record:view(r),replayed:true};throw new ConflictException('Collection already reviewed');}
 let journalEntryNo:string|null=null;
 if(state==='accepted'){
 const customer=await tx.user.findUnique({where:{id:r.customerId},select:{role:true,branch:true}});if(!customer||customer.role!=='customer'||customer.branch!==r.branch)throw new BadRequestException('Customer branch requires reconciliation');
 const w=await wallet(tx,r.customerId);let after:number;try{after=creditedBalance(w.balanceP,r.amountP);}catch{throw new BadRequestException('Wallet limit exceeded');}
 const changed=await tx.wallet.updateMany({where:{id:w.id,userId:r.customerId,type:'main',balanceP:w.balanceP,status:'active',currency:'GHS'},data:{balanceP:after}});if(changed.count!==1)throw new ConflictException('Wallet changed');
 const j=await this.journal.post(actor.name,'Independently counted agent cash intake','cash_collection_accepted',[{account:'1010 Cash on Hand — Teller Chest',debit:toGhs(r.amountP),memo:r.reference},{account:'2030 Member Wallet Liability',credit:toGhs(r.amountP),memo:r.reference}],actor.id,tx);journalEntryNo=j.entryNo;
 await tx.txn.create({data:{userId:r.customerId,type:'deposit',amountP:r.amountP,description:'Teller-verified agent cash collection',reference:r.reference,category:'Cash collection',balanceAfterP:after}});
 }
 const data={state,countedP:dto.countedP,reviewedBy:actor.id,reviewedAt:new Date(),reviewNote:note,journalEntryNo};const changed=await tx.cashCollection.updateMany({where:{id:r.id,state:'pending'},data});if(changed.count!==1)throw new ConflictException('Collection changed');
 await tx.auditLog.create({data:{actorId:actor.id,actorName:actor.name,actorRole:actor.role,action:'cash.collection.'+state,entityType:'cash_collection',entityId:r.id,detail:JSON.stringify({reference:r.reference,countedP:dto.countedP,journalEntryNo})}});
 return {record:view({...r,...data}),replayed:false};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}}
}
