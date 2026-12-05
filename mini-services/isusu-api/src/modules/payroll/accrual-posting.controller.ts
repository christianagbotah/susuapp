import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,ServiceUnavailableException,UseGuards} from '@nestjs/common';
import {IsIn,IsString,MaxLength,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma,toGhs,type Tx} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {catalogVersion} from '../journal/account-catalog';
import {buildAccrualPosting,syntheticPayrollAccrualAllowed} from './accrual-posting';
class PrepareDto {@IsString() @MinLength(5) @MaxLength(500) note:string;}
class DecideDto {@IsIn(['post','reject']) decision:'post'|'reject';@IsString() @MinLength(5) @MaxLength(500) note:string;}
const scope='synthetic_payroll_accrual_only';
const enabled=()=>syntheticPayrollAccrualAllowed(process.env);
function requireEnabled(){if(!enabled())throw new ServiceUnavailableException('Payroll accrual posting is not enabled outside isolated synthetic acceptance');}
function noteText(v:string){const n=v.trim();if(n.length<5)throw new BadRequestException('Substantive review note required');return n;}
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:10000};
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Payroll evidence changed; reload before retrying');throw e;}
async function actor(tx:Tx,u:JwtPayload,role:string){const r=await tx.user.findUnique({where:{id:u.sub},select:{role:true,name:true,id:true}});if(!r||r.role!==role)throw new ForbiddenException('Matching staff role required');return r;}
async function evidence(tx:Tx,id:string){
 const run=await tx.payrollDraftRun.findUnique({where:{id}})??await tx.payrollDraftCorrection.findUnique({where:{id}});if(!run)throw new NotFoundException('Payroll run not found');
 if(await tx.payrollDraftCorrection.findUnique({where:{supersedesId:id}}))throw new ConflictException('Payroll run superseded');
 const catalog=await tx.accountCatalogReview.findFirst({where:{version:catalogVersion},orderBy:{revision:'desc'}});if(!catalog)throw new BadRequestException('Current chart review required');
 let e:ReturnType<typeof buildAccrualPosting>;try{e=buildAccrualPosting(run,catalog);}catch{throw new BadRequestException('Completed independently reviewed payroll and current chart evidence required');}
 // No late-period posting through this path: the service period must not already be closed.
 const close=await tx.accountingPeriodClose.findFirst({where:{status:'closed',cutoff:{gt:e.start}}});if(close)throw new BadRequestException('Payroll service period is closed; separate correction required');
 return {...e,run,catalog};
}
@Controller('payroll/runs') @UseGuards(JwtAuthGuard,RolesGuard)
export class AccrualPostingController{
 constructor(private readonly journal:JournalService){}
 @Get(':id/accrual-postings') @Header('Cache-Control','no-store') @Roles('admin','accountant')
 async list(@Param('id') id:string){const rows=await prisma.payrollAccrualPosting.findMany({where:{runId:id},orderBy:{revision:'desc'},take:101});if(rows.length>100)throw new BadRequestException('Posting history exceeds supported limit');return {scope,enabled:enabled(),records:rows,settlement:'not_authorized'};}
 @Post(':id/accrual-postings') @Roles('admin')
 async prepare(@Param('id') id:string,@CurrentUser() u:JwtPayload,@Body() dto:PrepareDto){requireEnabled();const n=noteText(dto.note);try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'admin'),e=await evidence(tx,id);
 const latest=await tx.payrollAccrualPosting.findFirst({where:{period:e.run.period},orderBy:{revision:'desc'}});
 if(latest&&latest.status!=='rejected'){if(latest.runId===id&&latest.snapshotHash===e.snapshotHash&&latest.note===n&&latest.preparedBy===a.id)return {scope,record:latest,replayed:true,settlement:'not_authorized'};throw new ConflictException('This month already has pending or posted accrual evidence');}
 if(await tx.journalEntry.count({where:{source:'payroll_accrual:'+id}}))throw new ConflictException('Existing source journal requires reconciliation');
 const r=await tx.payrollAccrualPosting.create({data:{period:e.run.period,revision:(latest?.revision??0)+1,runId:id,catalogReviewId:e.catalog.id,snapshotHash:e.snapshotHash,totalP:e.totalP,preparedBy:a.id,note:n}});
 await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'payroll.accrual.prepare',entityType:'payroll_accrual',entityId:r.id,detail:'Synthetic accrual proposal only; no ledger or payment mutation'}});
 return {scope,record:r,replayed:false,settlement:'not_authorized'};
 },options);}catch(e){conflict(e);}}
 @Post(':id/accrual-postings/:postingId/decision') @HttpCode(200) @Roles('accountant')
 async decide(@Param('id') id:string,@Param('postingId') postingId:string,@CurrentUser() u:JwtPayload,@Body() dto:DecideDto){requireEnabled();const n=noteText(dto.note);try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'accountant');const r=await tx.payrollAccrualPosting.findUnique({where:{id:postingId}});if(!r||r.runId!==id)throw new NotFoundException('Posting proposal not found');if(r.preparedBy===a.id)throw new ForbiddenException('Independent posting reviewer required');
 const status=dto.decision==='post'?'posted':'rejected';
 if(r.status!=='pending'){if(r.status===status&&r.reviewedBy===a.id&&r.reviewNote===n){
  if(status==='posted'){
   const j=r.journalEntryNo?await tx.journalEntry.findUnique({where:{entryNo:r.journalEntryNo},include:{lines:true}}):null;
   if(!j||j.source!=='payroll_accrual:'+id||j.postedByUserId!==a.id||
      j.lines.reduce((v,l)=>v+l.debitP,0)!==r.totalP||j.lines.reduce((v,l)=>v+l.creditP,0)!==r.totalP||
      await tx.journalEntry.count({where:{source:'reversal:'+r.journalEntryNo}}))throw new ConflictException('Existing accrual posting requires reconciliation');
  }
  return {scope,record:r,replayed:true,settlement:'not_authorized'};
 }throw new ConflictException('Posting already reviewed');}
 let journalEntryNo:string|null=null;
 if(status==='posted'){
 // Serialize with journal cutoff closure on PostgreSQL; SQLite serializable transaction checks the same evidence.
 if(/^postgres(?:ql)?:/i.test(process.env.DATABASE_URL??''))await tx.$executeRaw`LOCK TABLE "AccountingPeriodClose", "JournalEntry", "JournalLine" IN SHARE ROW EXCLUSIVE MODE`;
 const e=await evidence(tx,id);if(e.snapshotHash!==r.snapshotHash||e.totalP!==r.totalP||e.catalog.id!==r.catalogReviewId||e.run.preparedBy===a.id)throw new ConflictException('Payroll source evidence changed or reviewer not independent');
 if(await tx.journalEntry.count({where:{source:'payroll_accrual:'+id}}))throw new ConflictException('Existing source journal requires reconciliation');
 const j=await this.journal.post(a.name,'Payroll accrual for '+r.period,'payroll_accrual:'+id,e.lines.map(l=>({account:l.account,debit:l.side==='debit'?toGhs(l.amountP):0,credit:l.side==='credit'?toGhs(l.amountP):0,memo:l.memo})),a.id,tx,e.postingDate);journalEntryNo=j.entryNo;
 }
 const data={status,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:n,journalEntryNo};const updated=await tx.payrollAccrualPosting.updateMany({where:{id:r.id,status:'pending'},data});if(updated.count!==1)throw new ConflictException('Posting changed');
 await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'payroll.accrual.'+status,entityType:'payroll_accrual',entityId:r.id,detail:JSON.stringify({journalEntryNo,period:r.period,settlement:'not_authorized'})}});
 return {scope,record:{...r,...data},replayed:false,settlement:'not_authorized'};
 },options);}catch(e){conflict(e);}}
}
