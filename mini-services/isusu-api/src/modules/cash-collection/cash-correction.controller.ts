import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsString,IsUUID,Matches,MaxLength,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma,toGhs,type Tx} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {syntheticDirectJournalAllowed} from '../journal/manual-posting-policy';
import {cashCorrectionSource,correctionDebit} from './cash-correction';
class PrepareDto {@Matches(/^COL-[A-Za-z0-9-]{1,100}$/) reference:string;@IsUUID('4') requestId:string;@IsString() @MinLength(10) @MaxLength(500) note:string;}
class DecisionDto {@IsIn(['post_synthetic','rejected']) decision:'post_synthetic'|'rejected';@IsString() @MinLength(10) @MaxLength(500) note:string;}
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:15000},scope='cash_collection_correction_only',authorization='not_authorized',physicalCustody='not_verified';
function fail(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028','P2004'].includes(e.code))throw new ConflictException('Correction changed; refresh before retrying');throw e;}
function note(v:string){const n=v.trim();if(n.length<10)throw new BadRequestException('Substantive rationale required');return n;}
async function actor(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true,branch:true}});if(!a||a.role!==role||role==='branch_manager'&&!a.branch)throw new ForbiddenException('Current staff role and assigned branch required');return a;}
async function original(tx:Tx,reference:string,branch?:string){
 const r=await tx.cashCollection.findFirst({where:{reference,...(branch===undefined?{}:{branch})}});if(!r)throw new NotFoundException('Collection not found');
 if(r.state!=='accepted'||!r.journalEntryNo)throw new BadRequestException('Accepted collection required');
 const j=await tx.journalEntry.findUnique({where:{entryNo:r.journalEntryNo},include:{lines:{take:3}}}),t=await tx.txn.findUnique({where:{reference}});
 if(!j||!t||await tx.journalEntry.findFirst({where:{source:'reversal:'+r.journalEntryNo}}))throw new BadRequestException('Original source unavailable or already reversed');
 const audits=await tx.auditLog.findMany({where:{entityType:'cash_collection',entityId:r.id,action:'cash.collection.accepted'},take:2});
 try{if(audits.length!==1||audits[0].actorId!==r.reviewedBy||audits[0].actorRole!=='teller')throw Error();const d=JSON.parse(audits[0].detail??'null');if(d?.reference!==r.reference||d.journalEntryNo!==r.journalEntryNo||d.countedP!==r.amountP)throw Error();return {r,sourceHash:cashCorrectionSource(r,j,t)};}catch{throw new BadRequestException('Complete accepted receipt, count and posting evidence required');}
}
async function audit(tx:Tx,a:{id:string;name:string;role:string},action:string,id:string,detail:string){await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action,entityType:'cash_correction',entityId:id,detail}});}
@Controller('cash-collection-corrections') @UseGuards(JwtAuthGuard,RolesGuard)
export class CashCorrectionController{
 constructor(private readonly journal:JournalService){}
 @Get() @Header('Cache-Control','no-store') @Roles('branch_manager','accountant')
 async list(@CurrentUser() u:JwtPayload){return prisma.$transaction(async tx=>{const a=await actor(tx,u,u.role);const rows=await tx.cashCorrection.findMany({where:a.role==='branch_manager'?{branch:a.branch!}:{},orderBy:[{createdAt:'desc'},{id:'desc'}],take:201});if(rows.length>200)throw new ConflictException('History exceeds supported bound');return {scope,authorization,physicalCustody,postingEnabled:syntheticDirectJournalAllowed(process.env),rows};},opts);}
 @Post() @Header('Cache-Control','no-store') @Roles('branch_manager')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:PrepareDto){const n=note(dto.note);try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'branch_manager'),prior=await tx.cashCorrection.findUnique({where:{requestId:dto.requestId}});
 if(prior){if(prior.branch!==a.branch||prior.preparedBy!==a.id||prior.reference!==dto.reference||prior.preparationNote!==n)throw new ConflictException('Request already used');return {scope,authorization,physicalCustody,record:prior,replayed:true};}
 const s=await original(tx,dto.reference,a.branch!);if(s.r.branch!==a.branch)throw new NotFoundException('Collection not found');if([s.r.agentId,s.r.reviewedBy].includes(a.id))throw new ForbiddenException('Independent branch manager required');
 const latest=await tx.cashCorrection.findFirst({where:{collectionId:s.r.id},orderBy:{revision:'desc'}});
 if(latest&&latest.status!=='rejected')throw new ConflictException('Prior correction must be rejected or resolved');
 const r=await tx.cashCorrection.create({data:{collectionId:s.r.id,reference:s.r.reference,branch:s.r.branch,customerId:s.r.customerId,amountP:s.r.amountP,sourceHash:s.sourceHash,requestId:dto.requestId,revision:(latest?.revision??0)+1,preparedBy:a.id,preparationNote:n}});
 await audit(tx,a,'cash.correction.prepare',r.id,'Source-linked proposal; no cash return or wallet debit');return {scope,authorization,physicalCustody,record:r,replayed:false};
 },opts);}catch(e){fail(e);}}
 @Post(':id/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
 async decide(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:DecisionDto){const n=note(dto.note);if(dto.decision==='post_synthetic'&&!syntheticDirectJournalAllowed(process.env))throw new ForbiddenException('Physical cash return policy and accounting acceptance required; disposable QA only');try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'accountant'),r=await tx.cashCorrection.findUnique({where:{id}});if(!r)throw new NotFoundException('Correction not found');if(r.preparedBy===a.id)throw new ForbiddenException('Independent accountant required');
 const status=dto.decision==='post_synthetic'?'posted':'rejected';
 if(r.status!=='pending'){if(r.status===status&&r.reviewedBy===a.id&&r.reviewNote===n){if(status==='posted'&&(!r.journalEntryNo||!r.transactionRef||!await tx.journalEntry.findUnique({where:{entryNo:r.journalEntryNo}})||!await tx.txn.findUnique({where:{reference:r.transactionRef}})))throw new ConflictException('Correction posting evidence missing');return {scope,authorization,physicalCustody,record:r,replayed:true};}throw new ConflictException('Correction already decided');}
 let journalEntryNo:string|null=null,transactionRef:string|null=null,balanceBeforeP:number|null=null,balanceAfterP:number|null=null;
 if(status==='posted'){
 const s=await original(tx,r.reference,r.branch);if(s.r.id!==r.collectionId||s.r.branch!==r.branch||s.r.customerId!==r.customerId||s.r.amountP!==r.amountP||s.sourceHash!==r.sourceHash)throw new ConflictException('Source changed');
 if([s.r.agentId,s.r.reviewedBy].includes(a.id))throw new ForbiddenException('Independent accountant required');
 const customer=await tx.user.findUnique({where:{id:r.customerId},select:{role:true,branch:true}});if(customer?.role!=='customer'||customer.branch!==r.branch)throw new ConflictException('Original customer branch required');
 const wallets=await tx.wallet.findMany({where:{userId:r.customerId,type:'main'},take:2});if(wallets.length!==1||wallets[0].status!=='active'||wallets[0].currency!=='GHS')throw new ConflictException('Active owned main wallet required');
 const w=wallets[0];balanceBeforeP=w.balanceP;try{balanceAfterP=correctionDebit(w.balanceP,r.amountP);}catch{throw new ConflictException('Insufficient current balance');}
 const changed=await tx.wallet.updateMany({where:{id:w.id,userId:r.customerId,type:'main',currency:'GHS',status:'active',balanceP:w.balanceP},data:{balanceP:balanceAfterP}});if(changed.count!==1)throw new ConflictException('Wallet changed');
 const j=await this.journal.post(a.name,'Synthetic cash collection correction '+r.reference,'reversal:'+s.r.journalEntryNo,[{account:'2030 Member Wallet Liability',debit:toGhs(r.amountP),memo:r.reference},{account:'1010 Cash on Hand — Teller Chest',credit:toGhs(r.amountP),memo:r.reference}],a.id,tx);
 journalEntryNo=j.entryNo;transactionRef='COR-'+r.reference;
 await tx.txn.create({data:{userId:r.customerId,type:'withdrawal',amountP:r.amountP,description:'Synthetic cash collection correction; physical return unverified',reference:transactionRef,category:'Cash collection correction',balanceAfterP}});
 }
 const data={status,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:n,journalEntryNo,transactionRef,balanceBeforeP,balanceAfterP};
 const changed=await tx.cashCorrection.updateMany({where:{id,status:'pending'},data});if(changed.count!==1)throw new ConflictException('Correction changed');
 await audit(tx,a,'cash.correction.'+status,id,JSON.stringify({collectionId:r.collectionId,journalEntryNo,transactionRef,physicalCustody}));return {scope,authorization,physicalCustody,record:{...r,...data},replayed:false};
 },opts);}catch(e){fail(e);}}
}
