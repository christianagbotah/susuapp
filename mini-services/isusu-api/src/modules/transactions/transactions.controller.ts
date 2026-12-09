import { BadRequestException, Body, ConflictException, Controller, Get, Header, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DataStoreService } from '../../data/data-store.service';
import { prisma,toP,toGhs } from '../../data/persistence';
import {Prisma,type InternalTransferReceipt} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {JournalService} from '../../data/journal.service';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {normalizedRecipient,transferMovement,recipientNameMatches} from './internal-transfer';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TransferDto } from './dto/transfer.dto';

// Only sender-scoped evidence is returned; never disclose the recipient's balance or ID.
const publicReceipt=(r:InternalTransferReceipt)=>({id:r.id,senderId:r.senderId,recipientName:r.recipientName,recipientPhone:r.recipientPhone,requestId:r.requestId,amountP:r.amountP,senderBeforeP:r.senderBeforeP,senderAfterP:r.senderAfterP,reference:r.reference,journalEntryNo:r.journalEntryNo,createdAt:r.createdAt});

@ApiTags('Transactions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly store: DataStoreService,
    private readonly journal:JournalService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List transactions of the authenticated user' })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'limit', required: false, example: 20 })
  list(
    @CurrentUser('sub') userId: string,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
  ) {
    return this.store.listTransactions(userId, type, limit ? parseInt(limit, 10) : 50);
  }

  @Get('recorded-history') @Header('Cache-Control','no-store') @UseGuards(RolesGuard) @Roles('customer')
  async recordedHistory(@CurrentUser('sub') userId:string,@Query('limit') raw?:string){
    if(raw!==undefined&&(typeof raw!=='string'||!/^([1-9]\d{0,2})$/.test(raw)||Number(raw)>100))throw new BadRequestException('History limit must be an integer from 1 to 100');
    const limit=raw===undefined?100:Number(raw);
    return prisma.$transaction(async tx=>{
      const asOf=new Date(),rows=await tx.txn.findMany({where:{userId,date:{lte:asOf}},orderBy:[{date:'desc'},{id:'desc'}],take:limit+1,select:{id:true,userId:true,type:true,amountP:true,balanceAfterP:true,currency:true,status:true,date:true,description:true,reference:true,category:true}});
      const visible=rows.slice(0,limit);if(visible.some(r=>r.currency!=='GHS'||!Number.isSafeInteger(r.amountP)||r.amountP<0||!Number.isSafeInteger(r.balanceAfterP)||r.balanceAfterP<0))throw new BadRequestException('Recorded history requires reconciliation');
      return {scope:'recent_recorded_transactions_only',asOf:asOf.toISOString(),limit,hasMore:rows.length>limit,rows:visible};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }
  @Get('internal-transfers') @Header('Cache-Control','no-store') @UseGuards(RolesGuard) @Roles('customer')
  async history(@CurrentUser('sub') userId:string){
    return prisma.$transaction(async tx=>{const main=await tx.wallet.findMany({where:{userId,type:'main'},take:2});const wallet=main.length===1&&main[0].status==='active'&&main[0].currency==='GHS'&&main[0].balanceP>=0?main[0]:null;const receipts=await tx.internalTransferReceipt.findMany({where:{senderId:userId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:100});const ids=receipts.map(r=>r.id),links=await tx.transferCorrection.findMany({where:{status:'posted',OR:[{senderId:userId,originalReceiptId:{in:ids}},{recipientId:userId,reversalReceiptId:{in:ids}}]},take:201,select:{originalReceiptId:true,reversalReceiptId:true,reference:true}});if(links.length>200)throw new ConflictException('Correction history exceeds supported bound');const mirrors=new Map(links.map(l=>[l.reversalReceiptId,l.reference])),corrected=new Set(links.map(l=>l.originalReceiptId));return {scope:'internal_registered_wallet_only',mainP:wallet?.balanceP??null,receipts:receipts.map(r=>({...publicReceipt(r),correctionOf:mirrors.get(r.id)??null,corrected:corrected.has(r.id)}))};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }
  @Post('transfer') @HttpCode(HttpStatus.CREATED) @UseGuards(RolesGuard) @Roles('customer')
  @ApiOperation({summary:'Transfer existing funds to another registered customer main wallet'})
  async transfer(@CurrentUser() user:{sub:string;name:string;role:string},@Body() dto:TransferDto){
    let phone:string;try{phone=normalizedRecipient(dto.recipientPhone);}catch{throw new BadRequestException('Choose a valid registered recipient');}
    const amountP=toP(dto.amount),note=dto.note?.trim()??'';
    try{return await prisma.$transaction(async tx=>{
      const previous=await tx.internalTransferReceipt.findUnique({where:{senderId_requestId:{senderId:user.sub,requestId:dto.requestId}}});
      if(previous){if(await tx.transferCorrection.findFirst({where:{reversalReceiptId:previous.id}}))throw new ConflictException('Staff correction is not a customer transfer request');if(previous.recipientPhone!==phone||previous.amountP!==amountP||previous.note!==note||(dto.expectedRecipientName!==undefined&&!recipientNameMatches(dto.expectedRecipientName,previous.recipientName)))throw new ConflictException('Request ID already used with different terms');return {receipt:publicReceipt(previous),replayed:true};}
      const sender=await tx.user.findUnique({where:{id:user.sub},select:{id:true,name:true,role:true}}),recipient=await tx.user.findUnique({where:{phone},select:{id:true,name:true,role:true}});
      if(!sender||sender.role!=='customer'||!recipient||recipient.role!=='customer'||recipient.id===user.sub||!recipientNameMatches(dto.expectedRecipientName,recipient.name))throw new BadRequestException('Registered recipient details not confirmed');
      const find=async(id:string)=>{const rows=await tx.wallet.findMany({where:{userId:id,type:'main'},take:2});if(rows.length!==1||rows[0].status!=='active'||rows[0].currency!=='GHS')throw new BadRequestException('Both customers require an active main wallet');return rows[0];};
      const from=await find(sender.id),to=await find(recipient.id);let m:ReturnType<typeof transferMovement>;try{m=transferMovement(from.balanceP,to.balanceP,amountP);}catch{throw new BadRequestException('Insufficient available balance or wallet limit');}
      const updates=[[from,m.senderAfterP],[to,m.recipientAfterP]] as const;
      for(const [wallet,after] of [...updates].sort((a,b)=>a[0].id.localeCompare(b[0].id))){const r=await tx.wallet.updateMany({where:{id:wallet.id,userId:wallet.userId,type:'main',status:'active',currency:'GHS',balanceP:wallet.balanceP},data:{balanceP:after}});if(r.count!==1)throw new ConflictException('Wallet changed; retry identical request');}
      const reference='TRF-'+randomUUID(),account='2030 Member Wallet Liability';
      const j=await this.journal.post(sender.name,'Registered member internal wallet transfer','internal_wallet_transfer',[{account,debit:toGhs(amountP),memo:'Sender liability reduction '+reference},{account,credit:toGhs(amountP),memo:'Recipient liability increase '+reference}],sender.id,tx);
      await tx.txn.createMany({data:[{userId:sender.id,type:'transfer',amountP,description:'Internal transfer to '+recipient.name,reference,category:'Internal transfer',balanceAfterP:m.senderAfterP,counterpartName:recipient.name},{userId:recipient.id,type:'internal_transfer_received',amountP,description:'Internal transfer from '+sender.name,reference:reference+'-C',category:'Internal transfer',balanceAfterP:m.recipientAfterP,counterpartName:sender.name}]});
      const receipt=await tx.internalTransferReceipt.create({data:{...m,senderId:sender.id,recipientId:recipient.id,recipientName:recipient.name,recipientPhone:phone,requestId:dto.requestId,note,reference,journalEntryNo:j.entryNo}});
      await tx.auditLog.create({data:{actorId:sender.id,actorName:sender.name,actorRole:user.role,action:'txn.transfer',entityType:'internal_transfer_receipt',entityId:receipt.id,detail:JSON.stringify({reference,journalEntryNo:j.entryNo,amountP})}});return {receipt:publicReceipt(receipt),replayed:false};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Transfer not confirmed; retry identical request');throw e;}
  }
}
