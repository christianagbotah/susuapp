import {BadRequestException,Body,ConflictException,Controller,Get,Header,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsInt,IsUUID,Min,Max} from 'class-validator';
import {Prisma} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {prisma,toGhs,type Tx} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {savingsMovement,MAX_P} from './individual-savings';
class SavingsTransferDto {@IsIn(['save','release']) direction:'save'|'release';@IsInt() @Min(1) @Max(MAX_P) amountP:number;@IsUUID('4') requestId:string;}
async function ownedPair(tx:Tx,userId:string){const wallets=await tx.wallet.findMany({where:{userId,type:{in:['main','savings']}},take:3});const main=wallets.find(w=>w.type==='main'),savings=wallets.find(w=>w.type==='savings');return wallets.length===2&&main&&savings&&[main,savings].every(w=>w.status==='active'&&w.currency==='GHS'&&Number.isInteger(w.balanceP)&&w.balanceP>=0)?{main,savings}:null;}
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable};
@Controller('wallets/individual-savings') @UseGuards(JwtAuthGuard,RolesGuard) @Roles('customer')
export class IndividualSavingsController{
 constructor(private readonly journal:JournalService){}
 @Get() @Header('Cache-Control','no-store')
 async list(@CurrentUser() u:JwtPayload){return prisma.$transaction(async tx=>{const pair=await ownedPair(tx,u.sub);const receipts=await tx.individualSavingsReceipt.findMany({where:{userId:u.sub},orderBy:[{createdAt:'desc'},{id:'desc'}],take:100});const ids=receipts.map(r=>r.id),links=await tx.savingsCorrection.findMany({where:{status:'posted',userId:u.sub,OR:[{originalReceiptId:{in:ids}},{reversalReceiptId:{in:ids}}]},take:201,select:{originalReceiptId:true,reversalReceiptId:true,reference:true}});if(links.length>200)throw new ConflictException('Correction history exceeds supported bound');const mirrors=new Map(links.map(l=>[l.reversalReceiptId,l.reference])),corrected=new Set(links.map(l=>l.originalReceiptId));return {status:pair?'available':'unavailable',currency:'GHS',mainP:pair?.main.balanceP??null,savingsP:pair?.savings.balanceP??null,receipts:receipts.map(r=>({...r,correctionOf:mirrors.get(r.id)??null,corrected:corrected.has(r.id)})),scope:'internal_wallet_reclassification_only',openingBalance:'not_certified'};},options);}
 @Post() async move(@CurrentUser() u:JwtPayload,@Body() dto:SavingsTransferDto){try{return await prisma.$transaction(async tx=>{
  const prior=await tx.individualSavingsReceipt.findUnique({where:{userId_requestId:{userId:u.sub,requestId:dto.requestId}}});if(prior){if(await tx.savingsCorrection.findFirst({where:{reversalReceiptId:prior.id}}))throw new ConflictException('Staff correction is not a customer transfer request');if(prior.amountP!==dto.amountP||prior.direction!==dto.direction)throw new ConflictException('Request ID already used with different terms');return {receipt:prior,replayed:true};}
  const pair=await ownedPair(tx,u.sub);if(!pair)throw new BadRequestException('Exactly one active main and savings wallet required; contact your institution');
  let m:ReturnType<typeof savingsMovement>;try{m=savingsMovement(pair.main.balanceP,pair.savings.balanceP,dto.amountP,dto.direction);}catch{throw new BadRequestException('Insufficient available balance or wallet limit');}
  for(const [wallet,after] of [[pair.main,m.mainAfterP],[pair.savings,m.savingsAfterP]] as const){const r=await tx.wallet.updateMany({where:{id:wallet.id,userId:u.sub,status:'active',currency:'GHS',balanceP:wallet.balanceP},data:{balanceP:after}});if(r.count!==1)throw new ConflictException('Wallet changed; retry identical request');}
  const reference='SAV-'+randomUUID(),amount=toGhs(m.amountP),source=m.direction==='save'?'individual_savings_save':'individual_savings_release';
  const main='2030 Member Wallet Liability',savings='2010 Member Savings Deposits (Susu)';
  const j=await this.journal.post(u.name,'Individual savings internal transfer',source,[{account:m.direction==='save'?main:savings,debit:amount},{account:m.direction==='save'?savings:main,credit:amount}],u.sub,tx);
  await tx.txn.create({data:{userId:u.sub,type:m.direction==='save'?'individual_savings_save':'individual_savings_release',amountP:m.amountP,description:m.direction==='save'?'Transfer to individual savings':'Transfer from individual savings',reference,category:'Individual savings',balanceAfterP:m.mainAfterP}});
  const receipt=await tx.individualSavingsReceipt.create({data:{...m,userId:u.sub,requestId:dto.requestId,reference,journalEntryNo:j.entryNo}});
  await tx.auditLog.create({data:{actorId:u.sub,actorName:u.name,actorRole:u.role,action:source,entityType:'individual_savings_receipt',entityId:receipt.id,detail:JSON.stringify({reference,journalEntryNo:j.entryNo,amountP:m.amountP,direction:m.direction})}});return {receipt,replayed:false};
 },options);}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Movement not confirmed; retry the identical request');throw e;}}
}
