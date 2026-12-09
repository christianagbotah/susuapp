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
import {savingsCorrectionSource,correctionMovement} from './savings-correction';
class PrepareDto {@Matches(/^SAV-[A-Za-z0-9-]{1,100}$/) reference:string;@IsUUID('4') requestId:string;@IsString() @MinLength(10) @MaxLength(500) note:string;}
class DecisionDto {@IsIn(['post','rejected']) decision:'post'|'rejected';@IsString() @MinLength(10) @MaxLength(500) note:string;}
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:15000};
const scope='individual_savings_correction_only',authorization='not_authorized';
function fail(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028','P2004'].includes(e.code))throw new ConflictException('Correction changed; refresh before retrying identical terms');throw e;}
function note(v:string){const n=v.trim();if(n.length<10)throw new BadRequestException('Substantive rationale required');return n;}
async function actor(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true}});if(!a||a.role!==role)throw new ForbiddenException('Current staff role required');return a;}
async function original(tx:Tx,reference:string){
 const r=await tx.individualSavingsReceipt.findUnique({where:{reference}});if(!r)throw new NotFoundException('Original receipt not found');
 if(await tx.savingsCorrection.findFirst({where:{reversalReceiptId:r.id}}))throw new BadRequestException('A correction receipt cannot be corrected through this path');
 const j=await tx.journalEntry.findUnique({where:{entryNo:r.journalEntryNo},include:{lines:{take:3}}}),t=await tx.txn.findUnique({where:{reference}});
 if(!j||!t||await tx.journalEntry.findFirst({where:{source:'reversal:'+r.journalEntryNo}}))throw new BadRequestException('Original source evidence unavailable');
 const audits=await tx.auditLog.findMany({where:{entityType:'individual_savings_receipt',entityId:r.id,action:j.source??''},take:2});
 if(audits.length!==1||audits[0].actorId!==r.userId||audits[0].actorRole!=='customer')throw new BadRequestException('Original customer audit evidence required');
 try{const detail=JSON.parse(audits[0].detail??'null');if(detail?.reference!==r.reference||detail.journalEntryNo!==r.journalEntryNo||detail.amountP!==r.amountP||detail.direction!==r.direction)throw Error('Audit terms mismatch');return {r,...savingsCorrectionSource(r,j,t)};}catch{throw new BadRequestException('Original receipt requires reconciliation');}
}
async function audit(tx:Tx,a:{id:string;name:string;role:string},action:string,id:string,detail:string){await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action,entityType:'savings_correction',entityId:id,detail}});}
@Controller('wallets/savings-corrections') @UseGuards(JwtAuthGuard,RolesGuard)
export class SavingsCorrectionController{
 constructor(private readonly journal:JournalService){}
 @Get() @Header('Cache-Control','no-store') @Roles('admin','accountant')
 async list(){const rows=await prisma.savingsCorrection.findMany({orderBy:[{createdAt:'desc'},{id:'desc'}],take:201});if(rows.length>200)throw new ConflictException('History exceeds supported bound');return {scope,authorization,postingEnabled:syntheticDirectJournalAllowed(process.env),rows};}
 @Post() @Header('Cache-Control','no-store') @Roles('admin')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:PrepareDto){const n=note(dto.note);try{return await prisma.$transaction(async tx=>{
  const a=await actor(tx,u,'admin'),prior=await tx.savingsCorrection.findUnique({where:{requestId:dto.requestId}});
  if(prior){if(prior.reference!==dto.reference||prior.preparedBy!==a.id||prior.preparationNote!==n)throw new ConflictException('Request already used');return {scope,authorization,record:prior,replayed:true};}
  const s=await original(tx,dto.reference);
  const latest=await tx.savingsCorrection.findFirst({where:{originalReceiptId:s.r.id},orderBy:{revision:'desc'}});
  if(latest&&latest.status!=='rejected')throw new ConflictException('Prior correction must be rejected or resolved');
  const r=await tx.savingsCorrection.create({data:{originalReceiptId:s.r.id,reference:s.r.reference,userId:s.r.userId,requestId:dto.requestId,revision:(latest?.revision??0)+1,direction:s.direction,amountP:s.amountP,sourceHash:s.sourceHash,preparedBy:a.id,preparationNote:n}});
  await audit(tx,a,'savings.correction.prepare',r.id,'Original source linked; no movement');return {scope,authorization,record:r,replayed:false};
 },opts);}catch(e){fail(e);}}
 @Post(':id/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
 async decide(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:DecisionDto){const n=note(dto.note);if(dto.decision==='post'&&!syntheticDirectJournalAllowed(process.env))throw new ForbiddenException('Correction posting requires commercial accounting acceptance; disposable QA only');try{return await prisma.$transaction(async tx=>{
  const a=await actor(tx,u,'accountant'),r=await tx.savingsCorrection.findUnique({where:{id}});if(!r)throw new NotFoundException('Correction not found');if(r.preparedBy===a.id)throw new ForbiddenException('Independent accountant required');
  const status=dto.decision==='post'?'posted':'rejected';
  if(r.status!=='pending'){if(r.status===status&&r.reviewedBy===a.id&&r.reviewNote===n){if(status==='posted'&&(!r.reversalReceiptId||!await tx.individualSavingsReceipt.findUnique({where:{id:r.reversalReceiptId}})))throw new ConflictException('Correction receipt missing');return {scope,authorization,record:r,replayed:true};}throw new ConflictException('Correction already decided');}
  let reversalReceiptId:string|null=null;
  if(status==='posted'){
   const s=await original(tx,r.reference);if(s.r.id!==r.originalReceiptId||s.r.userId!==r.userId||s.sourceHash!==r.sourceHash||s.direction!==r.direction||s.amountP!==r.amountP)throw new ConflictException('Original evidence changed');
   const member=await tx.user.findUnique({where:{id:r.userId},select:{role:true}});if(member?.role!=='customer')throw new ConflictException('Current customer required');
   const wallets=await tx.wallet.findMany({where:{userId:r.userId,type:{in:['main','savings']}},take:3}),main=wallets.find(w=>w.type==='main'),savings=wallets.find(w=>w.type==='savings');
   if(wallets.length!==2||!main||!savings||wallets.some(w=>w.status!=='active'||w.currency!=='GHS'))throw new ConflictException('Active owned wallet pair required');
   let m:ReturnType<typeof correctionMovement>;try{m=correctionMovement(s.r,main.balanceP,savings.balanceP);}catch{throw new ConflictException('Insufficient current funds or wallet capacity');}
   for(const [w,after] of ([[main,m.mainAfterP],[savings,m.savingsAfterP]] as const).slice().sort((x,y)=>x[0].id.localeCompare(y[0].id))){const c=await tx.wallet.updateMany({where:{id:w.id,userId:r.userId,type:w.type,currency:'GHS',status:'active',balanceP:w.balanceP},data:{balanceP:after}});if(c.count!==1)throw new ConflictException('Wallet changed');}
   const reference='SAV-'+randomUUID(),source=m.direction==='save'?'individual_savings_save':'individual_savings_release',amount=toGhs(m.amountP),W='2030 Member Wallet Liability',S='2010 Member Savings Deposits (Susu)';
   const j=await this.journal.post(a.name,'Approved savings correction '+r.reference,source,[{account:m.direction==='save'?W:S,debit:amount,memo:r.reference},{account:m.direction==='save'?S:W,credit:amount,memo:r.reference}],a.id,tx);
   await tx.txn.create({data:{userId:r.userId,type:source,amountP:m.amountP,description:'Approved savings correction of '+r.reference,reference,category:'Individual savings',balanceAfterP:m.mainAfterP}});
   const receipt=await tx.individualSavingsReceipt.create({data:{...m,userId:r.userId,requestId:randomUUID(),reference,journalEntryNo:j.entryNo}});
   reversalReceiptId=receipt.id;
  }
  const changed=await tx.savingsCorrection.updateMany({where:{id,status:'pending'},data:{status,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:n,reversalReceiptId}});if(changed.count!==1)throw new ConflictException('Correction changed');
  await audit(tx,a,'savings.correction.'+status,id,JSON.stringify({original:r.originalReceiptId,reversal:reversalReceiptId}));return {scope,authorization,record:await tx.savingsCorrection.findUniqueOrThrow({where:{id}}),replayed:false};
 },opts);}catch(e){fail(e);}}
}
