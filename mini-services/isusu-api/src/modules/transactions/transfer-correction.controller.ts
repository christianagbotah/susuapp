import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsString,IsUUID,Matches,MaxLength,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {prisma,toGhs,type Tx} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {syntheticDirectJournalAllowed} from '../journal/manual-posting-policy';
import {transferCorrectionSource,reverseTransferMovement} from './transfer-correction';
class PrepareDto {@Matches(/^TRF-[A-Za-z0-9-]{1,100}$/) reference:string;@IsUUID('4') requestId:string;@IsString() @MinLength(10) @MaxLength(500) note:string;}
class DecisionDto {@IsIn(['post','rejected']) decision:'post'|'rejected';@IsString() @MinLength(10) @MaxLength(500) note:string;}
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:15000};
const scope='individual_transfer_correction_only',authorization='not_authorized';
function fail(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028','P2004'].includes(e.code))throw new ConflictException('Correction changed; refresh before retrying identical terms');throw e;}
function note(v:string){const n=v.trim();if(n.length<10)throw new BadRequestException('Substantive rationale required');return n;}
async function actor(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true}});if(!a||a.role!==role)throw new ForbiddenException('Current staff role required');return a;}
async function original(tx:Tx,reference:string){
 const r=await tx.internalTransferReceipt.findUnique({where:{reference}});if(!r)throw new NotFoundException('Original receipt not found');
 if(await tx.transferCorrection.findFirst({where:{reversalReceiptId:r.id}}))throw new BadRequestException('A correction receipt cannot be corrected through this path');
 const j=await tx.journalEntry.findUnique({where:{entryNo:r.journalEntryNo},include:{lines:{take:3}}}),t=await tx.txn.findUnique({where:{reference}}),credit=await tx.txn.findUnique({where:{reference:reference+'-C'}});
 if(!j||!t||!credit||await tx.journalEntry.findFirst({where:{source:'reversal:'+r.journalEntryNo}}))throw new BadRequestException('Original source evidence unavailable');
 const audits=await tx.auditLog.findMany({where:{entityType:'internal_transfer_receipt',entityId:r.id,action:'txn.transfer'},take:2});
 if(audits.length!==1||audits[0].actorId!==r.senderId||audits[0].actorRole!=='customer')throw new BadRequestException('Original customer audit evidence required');
 try{const detail=JSON.parse(audits[0].detail??'null');if(detail?.reference!==r.reference||detail.journalEntryNo!==r.journalEntryNo||detail.amountP!==r.amountP)throw Error('Audit terms mismatch');return {r,...transferCorrectionSource(r,j,t,credit)};}catch{throw new BadRequestException('Original receipt requires reconciliation');}
}
async function audit(tx:Tx,a:{id:string;name:string;role:string},action:string,id:string,detail:string){await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action,entityType:'transfer_correction',entityId:id,detail}});}
@Controller('transactions/transfer-corrections') @UseGuards(JwtAuthGuard,RolesGuard)
export class TransferCorrectionController{
 constructor(private readonly journal:JournalService){}
 @Get() @Header('Cache-Control','no-store') @Roles('admin','accountant')
 async list(){const rows=await prisma.transferCorrection.findMany({orderBy:[{createdAt:'desc'},{id:'desc'}],take:201});if(rows.length>200)throw new ConflictException('History exceeds supported bound');return {scope,authorization,postingEnabled:syntheticDirectJournalAllowed(process.env),rows};}
 @Post() @Header('Cache-Control','no-store') @Roles('admin')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:PrepareDto){const n=note(dto.note);try{return await prisma.$transaction(async tx=>{
  const a=await actor(tx,u,'admin'),prior=await tx.transferCorrection.findUnique({where:{requestId:dto.requestId}});
  if(prior){if(prior.reference!==dto.reference||prior.preparedBy!==a.id||prior.preparationNote!==n)throw new ConflictException('Request already used');return {scope,authorization,record:prior,replayed:true};}
  const s=await original(tx,dto.reference);
  const latest=await tx.transferCorrection.findFirst({where:{originalReceiptId:s.r.id},orderBy:{revision:'desc'}});
  if(latest&&latest.status!=='rejected')throw new ConflictException('Prior correction must be rejected or resolved');
  const r=await tx.transferCorrection.create({data:{originalReceiptId:s.r.id,reference:s.r.reference,senderId:s.r.senderId,recipientId:s.r.recipientId,requestId:dto.requestId,revision:(latest?.revision??0)+1,amountP:s.amountP,sourceHash:s.sourceHash,preparedBy:a.id,preparationNote:n}});
  await audit(tx,a,'transfer.correction.prepare',r.id,'Original source linked; no movement');return {scope,authorization,record:r,replayed:false};
 },opts);}catch(e){fail(e);}}
 @Post(':id/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
 async decide(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:DecisionDto){const n=note(dto.note);if(dto.decision==='post'&&!syntheticDirectJournalAllowed(process.env))throw new ForbiddenException('Correction posting requires commercial accounting acceptance; disposable QA only');try{return await prisma.$transaction(async tx=>{
  const a=await actor(tx,u,'accountant'),r=await tx.transferCorrection.findUnique({where:{id}});if(!r)throw new NotFoundException('Correction not found');if(r.preparedBy===a.id)throw new ForbiddenException('Independent accountant required');
  const status=dto.decision==='post'?'posted':'rejected';
  if(r.status!=='pending'){if(r.status===status&&r.reviewedBy===a.id&&r.reviewNote===n){if(status==='posted'&&(!r.reversalReceiptId||!await tx.internalTransferReceipt.findUnique({where:{id:r.reversalReceiptId}})))throw new ConflictException('Correction receipt missing');return {scope,authorization,record:r,replayed:true};}throw new ConflictException('Correction already decided');}
  let reversalReceiptId:string|null=null;
  if(status==='posted'){
   const s=await original(tx,r.reference);if(s.r.id!==r.originalReceiptId||s.r.senderId!==r.senderId||s.r.recipientId!==r.recipientId||s.sourceHash!==r.sourceHash||s.amountP!==r.amountP)throw new ConflictException('Original evidence changed');
   // Never collect from a different member or infer current wallet identity from a phone number.
   const fromUser=await tx.user.findUnique({where:{id:r.recipientId},select:{id:true,role:true,name:true}}),toUser=await tx.user.findUnique({where:{id:r.senderId},select:{id:true,role:true,name:true,phone:true}});
   if(fromUser?.role!=='customer'||toUser?.role!=='customer'||fromUser.id===toUser.id)throw new ConflictException('Original customer identities required');
   const wallet=async(id:string)=>{const rows=await tx.wallet.findMany({where:{userId:id,type:'main'},take:2});if(rows.length!==1||rows[0].status!=='active'||rows[0].currency!=='GHS')throw new ConflictException('Active main wallets required');return rows[0];};
   const from=await wallet(fromUser.id),to=await wallet(toUser.id);
   let m:ReturnType<typeof reverseTransferMovement>;try{m=reverseTransferMovement(s.r,to.balanceP,from.balanceP);}catch{throw new ConflictException('Insufficient current recipient funds or original sender wallet capacity');}
   for(const [w,after] of ([[from,m.senderAfterP],[to,m.recipientAfterP]] as const).slice().sort((x,y)=>x[0].id.localeCompare(y[0].id))){const c=await tx.wallet.updateMany({where:{id:w.id,userId:w.userId,type:'main',currency:'GHS',status:'active',balanceP:w.balanceP},data:{balanceP:after}});if(c.count!==1)throw new ConflictException('Wallet changed');}
   const reference='TRF-'+randomUUID(),source='internal_wallet_transfer',amount=toGhs(m.amountP),W='2030 Member Wallet Liability';
   const j=await this.journal.post(a.name,'Approved internal transfer correction '+r.reference,source,[{account:W,debit:amount,memo:'Original recipient liability reduction '+r.reference},{account:W,credit:amount,memo:'Original sender liability increase '+r.reference}],a.id,tx);
   await tx.txn.createMany({data:[{userId:fromUser.id,type:'transfer',amountP:m.amountP,description:'Staff-approved return of '+r.reference,reference,category:'Internal transfer',balanceAfterP:m.senderAfterP,counterpartName:toUser.name},{userId:toUser.id,type:'internal_transfer_received',amountP:m.amountP,description:'Staff-approved return of '+r.reference,reference:reference+'-C',category:'Internal transfer',balanceAfterP:m.recipientAfterP,counterpartName:fromUser.name}]});
   const receipt=await tx.internalTransferReceipt.create({data:{...m,senderId:fromUser.id,recipientId:toUser.id,recipientName:toUser.name,recipientPhone:toUser.phone,requestId:randomUUID(),note:'Staff-approved correction of '+r.reference,reference,journalEntryNo:j.entryNo}});
   reversalReceiptId=receipt.id;
  }
  const changed=await tx.transferCorrection.updateMany({where:{id,status:'pending'},data:{status,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:n,reversalReceiptId}});if(changed.count!==1)throw new ConflictException('Correction changed');
  await audit(tx,a,'transfer.correction.'+status,id,JSON.stringify({original:r.originalReceiptId,reversal:reversalReceiptId}));return {scope,authorization,record:await tx.transferCorrection.findUniqueOrThrow({where:{id}}),replayed:false};
 },opts);}catch(e){fail(e);}}
}
