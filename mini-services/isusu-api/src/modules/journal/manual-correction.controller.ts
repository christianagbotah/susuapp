import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsString,IsUUID,Matches,MaxLength,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma,type Tx} from '../../data/persistence';
import {JournalService} from '../../data/journal.service';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {catalogVersion} from './account-catalog';
import {reviewedCatalog} from './opening-balance-evidence';
import {manualCorrectionSource} from './manual-correction';
import {syntheticDirectJournalAllowed} from './manual-posting-policy';
class PrepareDto {@Matches(/^JV-[A-Za-z0-9-]{1,100}$/) entryNo:string;@IsUUID('4') requestId:string;@IsString() @MinLength(5) @MaxLength(500) note:string;}
class DecisionDto {@IsIn(['post','rejected']) decision:'post'|'rejected';@IsString() @MinLength(5) @MaxLength(500) note:string;}
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:15000};
const scope='manual_non_control_reversal' as const;
function note(v:string){const n=v.trim();if(n.length<5)throw new BadRequestException('Substantive note required');return n;}
function fail(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028','P2004'].includes(e.code))throw new ConflictException('Correction changed; refresh before retrying identical request');throw e;}
async function lock(tx:Tx){if(/^postgres(?:ql)?:/i.test(process.env.DATABASE_URL??''))await tx.$executeRaw`LOCK TABLE "AccountingPeriodClose","JournalEntry","JournalLine","ManualJournalCorrection" IN SHARE ROW EXCLUSIVE MODE`;}
async function actor(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,role:true,name:true}});if(!a||a.role!==role)throw new ForbiddenException('Current staff role required');return a;}
async function source(tx:Tx,entryNo:string){
 const e=await tx.journalEntry.findUnique({where:{entryNo},include:{lines:{take:101}}});
 if(!e)throw new NotFoundException('Original journal not found');
 if(await tx.journalEntry.findFirst({where:{source:'reversal:'+entryNo}}))throw new ConflictException('Original already reversed');
 const a=await tx.auditLog.findMany({where:{entityType:'journal_entry',entityId:entryNo,action:'journal.post'},take:2,select:{actorId:true}});
 if(a.length!==1||a[0].actorId!==e.postedByUserId)throw new BadRequestException('Original manual posting audit required');
 const chart=await tx.accountCatalogReview.findFirst({where:{version:catalogVersion},orderBy:{revision:'desc'}});
 try{const c=reviewedCatalog(chart,new Date());return {...manualCorrectionSource(e,new Date()),catalogReviewId:c.id};}catch{throw new BadRequestException('Current reviewed chart and eligible non-control manual source required');}
}
async function audit(tx:Tx,u:{id:string;name:string;role:string},action:string,id:string,detail:string){await tx.auditLog.create({data:{actorId:u.id,actorName:u.name,actorRole:u.role,action,entityType:'manual_journal_correction',entityId:id,detail}});}
@Controller('accounting/manual-corrections') @UseGuards(JwtAuthGuard,RolesGuard)
export class ManualCorrectionController{
 constructor(private readonly journal:JournalService){}
 @Get() @Header('Cache-Control','no-store') @Roles('admin','accountant','compliance_officer')
 async list(){const rows=await prisma.manualJournalCorrection.findMany({orderBy:[{createdAt:'desc'},{id:'desc'}],take:201});if(rows.length>200)throw new ConflictException('Correction history exceeds supported bound');return {scope,postingEnabled:syntheticDirectJournalAllowed(process.env),authorization:'not_authorized',rows};}
 @Post() @Header('Cache-Control','no-store') @Roles('admin')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:PrepareDto){const n=note(dto.note);try{return await prisma.$transaction(async tx=>{
  await lock(tx);const a=await actor(tx,u,'admin');
  const prior=await tx.manualJournalCorrection.findUnique({where:{requestId:dto.requestId}});
  if(prior){if(prior.preparedBy!==a.id||prior.entryNo!==dto.entryNo||prior.preparationNote!==n)throw new ConflictException('Request already used for different correction');return {scope,record:prior,replayed:true,authorization:'not_authorized'};}
  const latest=await tx.manualJournalCorrection.findFirst({where:{entryNo:dto.entryNo},orderBy:{revision:'desc'}});
  if(latest&&latest.status!=='rejected')throw new ConflictException('Prior correction must be rejected or resolved');
  const s=await source(tx,dto.entryNo);
  const r=await tx.manualJournalCorrection.create({data:{entryNo:dto.entryNo,requestId:dto.requestId,revision:(latest?.revision??0)+1,snapshotJson:s.snapshotJson,snapshotHash:s.snapshotHash,catalogReviewId:s.catalogReviewId,preparedBy:a.id,preparationNote:n}});
  await audit(tx,a,'journal.correction.prepare',r.id,'Source-bound non-control correction proposal');return {scope,record:r,replayed:false,authorization:'not_authorized'};
 },opts);}catch(e){fail(e);}}
 @Post(':id/decision') @Header('Cache-Control','no-store') @HttpCode(200) @Roles('accountant')
 async decide(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:DecisionDto){
  const n=note(dto.note);if(dto.decision==='post'&&!syntheticDirectJournalAllowed(process.env))throw new ForbiddenException('Correction posting requires commercial accounting acceptance; disposable CI only');
  try{return await prisma.$transaction(async tx=>{
   await lock(tx);const a=await actor(tx,u,'accountant'),r=await tx.manualJournalCorrection.findUnique({where:{id}});if(!r)throw new NotFoundException('Correction not found');if(r.preparedBy===a.id)throw new ForbiddenException('Independent accountant required');
   const status=dto.decision==='post'?'posted':'rejected';
   if(r.status!=='draft'){if(r.status===status&&r.reviewedBy===a.id&&r.reviewNote===n){if(status==='posted'&&(!r.postedEntryNo||!await tx.journalEntry.findUnique({where:{entryNo:r.postedEntryNo}})))throw new ConflictException('Posted correction evidence missing');return {scope,record:r,replayed:true,authorization:'not_authorized'};}throw new ConflictException('Correction already resolved');}
   let postedEntryNo:string|null=null;
   if(dto.decision==='post'){
    const s=await source(tx,r.entryNo);
    if(s.snapshotHash!==r.snapshotHash||s.snapshotJson!==r.snapshotJson||s.catalogReviewId!==r.catalogReviewId)throw new ConflictException('Original evidence changed; reject and prepare again');
    const j=await this.journal.post(a.name,'Approved manual reversal '+r.entryNo,'reversal:'+r.entryNo,s.mirror,a.id,tx);postedEntryNo=j.entryNo;
   }
   const changed=await tx.manualJournalCorrection.updateMany({where:{id,status:'draft'},data:{status,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:n,postedEntryNo}});if(changed.count!==1)throw new ConflictException('Correction changed');
   await audit(tx,a,'journal.correction.'+status,id,postedEntryNo??'Rejected without posting');
   return {scope,record:await tx.manualJournalCorrection.findUniqueOrThrow({where:{id}}),replayed:false,authorization:'not_authorized'};
  },opts);}catch(e){fail(e);}
 }
}
