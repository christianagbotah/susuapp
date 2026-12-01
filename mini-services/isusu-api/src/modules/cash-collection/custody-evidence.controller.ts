import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,Query,UseGuards} from '@nestjs/common';
import {IsIn,IsInt,IsOptional,IsString,IsUUID,Max,MaxLength,Min,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma,type Tx} from '../../data/persistence';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {JwtPayload} from '../../data/types';
import {intakeDay} from './intake-reconciliation';
import {snapshot as intakeEvidenceSnapshot} from './intake-reconciliation.controller';
import {custodyDayComparison} from './custody-day-comparison';
import {custodyKinds,custodyTerms,custodyDecision,type CustodyKind} from './custody-evidence';
class PrepareDto {@IsUUID('4') requestId:string;@IsString() @MaxLength(10) day:string;@IsIn([...custodyKinds]) kind:CustodyKind;@IsString() @MaxLength(100) sourceReference:string;@IsInt() @Min(0) @Max(2147483647) observedP:number;@IsString() @MinLength(5) @MaxLength(500) note:string;}
class ReviewDto {@IsIn(['compare','reject']) decision:'compare'|'reject';@IsOptional() @IsInt() @Min(0) @Max(2147483647) countedP?:number|null;@IsString() @MinLength(5) @MaxLength(500) note:string;}
const scope='physical_custody_evidence_only',options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000};
async function actor(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true,branch:true}});if(!a||a.role!==role||!a.branch)throw new ForbiddenException('Assigned branch and matching staff role required');return {...a,branch:a.branch};}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Custody evidence changed; reload before retrying');throw e;}
@Controller('cash-custody-evidence') @UseGuards(JwtAuthGuard,RolesGuard)
export class CustodyEvidenceController{
 @Get() @Header('Cache-Control','no-store') @Roles('teller','branch_manager')
 async list(@CurrentUser() u:JwtPayload,@Query('day') day:string){try{intakeDay(day);}catch{throw new BadRequestException('Valid Ghana calendar day required');}return prisma.$transaction(async tx=>{const a=await actor(tx,u,u.role);const records=await tx.cashCustodyEvidence.findMany({where:{branch:a.branch,day,...(a.role==='teller'?{tellerId:a.id}:{})},orderBy:[{createdAt:'desc'},{id:'desc'}],take:501});if(records.length>500)throw new BadRequestException('Evidence limit exceeded');return {scope,authorization:'not_authorized',branch:a.branch,records};},options);}
 @Get('day-comparison') @Header('Cache-Control','no-store') @Roles('teller','branch_manager')
 async compareDay(@CurrentUser() u:JwtPayload,@Query('day') day:string,@Query('tellerId') requested?:string){
  try{intakeDay(day);}catch{throw new BadRequestException('Valid Ghana calendar day required');}
  return prisma.$transaction(async tx=>{const a=await actor(tx,u,u.role),tellerId=a.role==='teller'?a.id:requested;
   if(!tellerId||typeof tellerId!=='string'||tellerId.length>120||(a.role==='teller'&&requested!==undefined&&requested!==a.id))throw new ForbiddenException('Own teller or recorded branch teller required');
   const records=await tx.cashCustodyEvidence.findMany({where:{day,branch:a.branch,tellerId},take:501});
   if(a.role==='branch_manager'&&!records.length)throw new NotFoundException('No recorded custody evidence for this branch teller');
   const reviews=await tx.cashIntakeReconciliation.findMany({where:{day,branch:a.branch,tellerId},take:501});
   let intake:Awaited<ReturnType<typeof intakeEvidenceSnapshot>>|null=null;try{intake=await intakeEvidenceSnapshot(tx,day,tellerId,a.branch);}catch(e){if(!(e instanceof BadRequestException))throw e;}
   try{return custodyDayComparison(day,a.branch,tellerId,records,intake,reviews);}catch{throw new BadRequestException('Complete drawer comparison evidence unavailable');}
  },options);
 }
 @Post() @Roles('teller')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:PrepareDto){let terms:ReturnType<typeof custodyTerms>;try{terms=custodyTerms(dto);}catch{throw new BadRequestException('Valid observed count or handoff evidence and source reference required');}try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'teller'),old=await tx.cashCustodyEvidence.findUnique({where:{tellerId_requestId:{tellerId:a.id,requestId:dto.requestId}}});
 if(old){if(old.branch!==a.branch||old.day!==terms.day||old.kind!==terms.kind||old.sourceReference!==terms.sourceReference||old.observedP!==terms.observedP||old.note!==terms.note)throw new ConflictException('Request already used for different custody evidence');return {scope,authorization:'not_authorized',record:old,replayed:true};}
 const r=await tx.cashCustodyEvidence.create({data:{...terms,requestId:dto.requestId,tellerId:a.id,branch:a.branch}});
 await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'cash.custody.prepare',entityType:'cash_custody_evidence',entityId:r.id,detail:'Observed physical evidence only; no authorization, posting or settlement'}});
 return {scope,authorization:'not_authorized',record:r,replayed:false};
 },options);}catch(e){conflict(e);}}
 @Post(':id/review') @HttpCode(200) @Roles('branch_manager')
 async review(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:ReviewDto){const reviewNote=dto.note.trim();if(reviewNote.length<5)throw new BadRequestException('Independent observation rationale required');try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'branch_manager'),r=await tx.cashCustodyEvidence.findUnique({where:{id}});if(!r||r.branch!==a.branch)throw new NotFoundException('Custody evidence not found');if(r.tellerId===a.id)throw new ForbiddenException('Independent reviewer required');
 let d:ReturnType<typeof custodyDecision>;try{d=custodyDecision(r.observedP,dto.countedP??null,dto.decision);}catch{throw new BadRequestException('Independent observed amount or explicit rejection required');}
 if(r.status!=='pending'){if(r.status===d.status&&r.reviewedBy===a.id&&r.countedP===d.countedP&&r.reviewNote===reviewNote)return {scope,authorization:'not_authorized',record:r,replayed:true};throw new ConflictException('Custody evidence already reviewed');}
 const data={...d,reviewedBy:a.id,reviewedAt:new Date(),reviewNote},changed=await tx.cashCustodyEvidence.updateMany({where:{id,status:'pending'},data});if(changed.count!==1)throw new ConflictException('Custody evidence changed');
 await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'cash.custody.'+d.status,entityType:'cash_custody_evidence',entityId:id,detail:'Independent physical evidence comparison; no balance adjustment or transfer approval'}});
 return {scope,authorization:'not_authorized',record:{...r,...data},replayed:false};
 },options);}catch(e){conflict(e);}}
}
