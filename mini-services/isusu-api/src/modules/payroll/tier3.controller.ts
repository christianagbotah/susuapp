import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,HttpCode,NotFoundException,Param,Post,Query,UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {IsIn,IsInt,IsOptional,IsString,Matches,Max,MaxLength,Min,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
class SchemeDto {
 @IsString() @MinLength(2) @MaxLength(150) trusteeName:string;
 @IsString() @MinLength(2) @MaxLength(150) schemeName:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,79}$/) schemeReference:string;
}
class ElectionDto {
 @IsString() @MaxLength(100) staffId:string;
 @IsOptional() @IsString() @MaxLength(100) schemeId?:string;
 @IsOptional() @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,99}$/) memberReference?:string;
 @Matches(/^2026-(09|10|11|12)$/) effectiveMonth:string;
 @IsInt() @Min(0) @Max(2147483647) employeeP:number;
 @IsInt() @Min(0) @Max(2147483647) employerP:number;
 @IsString() @MinLength(5) @MaxLength(500) reason:string;
}
class ReadinessQuery {
 @Matches(/^2026-(09|10|11|12)$/) period:string;
}
class ReviewDto {
 @IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';
 @IsString() @MinLength(5) @MaxLength(150) evidenceReference:string;
 @IsString() @MinLength(5) @MaxLength(500) note:string;
}
class PeriodReviewDto extends ReviewDto {
 @Matches(/^2026-(09|10|11|12)$/) period:string;
}
function reviewFields(dto:ReviewDto,user:JwtPayload){const evidenceReference=dto.evidenceReference.trim(),note=dto.note.trim();if(evidenceReference.length<5||note.length<5)throw new BadRequestException('Evidence reference and review note required');return {decision:dto.decision,evidenceReference,note,reviewedBy:user.sub};}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Registry changed; refresh before retrying');throw e;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,id:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'tier3_registry',entityId:id,detail:'Recorded proposal; no verified tax eligibility or payment authority; personal references excluded'}});}
@ApiTags('Voluntary pension registry') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard)
@Controller('payroll/tier3')
export class Tier3Controller {
 @Get() @Roles('admin','accountant')
 async list(){const [schemes,staff]=await Promise.all([prisma.tier3Scheme.findMany({orderBy:{schemeName:'asc'},take:501,include:{review:true}}),prisma.payrollStaff.findMany({orderBy:{staffCode:'asc'},take:501,select:{id:true,staffCode:true,name:true,tier3Elections:{orderBy:{effectiveMonth:'desc'},include:{scheme:true,review:true,periodReviews:{orderBy:{period:'desc'}}}}}})]);if(schemes.length>500||staff.length>500)throw new BadRequestException('Registry exceeds supported size');return {schemes,staff,status:'recorded_unverified',authorization:'not_authorized'};}
 @Get('period-readiness') @Roles('admin','accountant')
 async readiness(@Query() q:ReadinessQuery){
  const staff=await prisma.payrollStaff.findMany({take:501,orderBy:{staffCode:'asc'},include:{eligibility:{where:{effectiveMonth:{lte:q.period}},orderBy:{effectiveMonth:'desc'},take:1},salaries:{where:{effectiveMonth:{lte:q.period}},orderBy:{effectiveMonth:'desc'},take:1,include:{amendments:{orderBy:{revision:'desc'},take:1}}},tier3Elections:{where:{effectiveMonth:{lte:q.period}},orderBy:{effectiveMonth:'desc'},take:1,include:{review:true,periodReviews:{where:{period:q.period},take:1},scheme:{include:{review:true}}}}}});
  if(staff.length>500)throw new BadRequestException('Roster exceeds supported review size');
  const rows=staff.map(s=>{const e=s.tier3Elections[0],salary=s.salaries[0],basicP=(salary?.amendments[0]??salary)?.basicP??null,capP=basicP===null?null:Number(BigInt(basicP)*1650n/10000n);let status:string;
   if(!s.eligibility[0]||s.eligibility[0].status==='requires_review')status='eligibility_requires_review';
   else if(s.eligibility[0].status==='excluded')status='excluded';
   else if(!e)status='no_election';
   else if(e.review?.decision!=='reviewed')status='election_requires_review';
   else if(e.employeeP===0&&e.employerP===0)status='reviewed_zero_election';
   else if(e.scheme?.review?.decision!=='reviewed'||!e.memberReference)status='scheme_requires_review';
   else if(basicP===null||capP===null)status='salary_required';
   else if(e.employeeP+e.employerP>capP)status='ceiling_exceeded';
   else if((e.periodReviews[0]??e.review).decision!=='reviewed'||(e.periodReviews[0]??e.review).basicP!==basicP)status='salary_changed_since_review';
   else status='reviewed_candidate_only';
   return {staffId:s.id,staffCode:s.staffCode,name:s.name,electionId:e?.id??null,schemeReference:e?.scheme?.schemeReference??null,effectiveMonth:e?.effectiveMonth??null,basicP,capP,employeeP:e?.employeeP??0,employerP:e?.employerP??0,status};
  });
  const allowed=['excluded','no_election','reviewed_zero_election','reviewed_candidate_only'];const candidates=rows.filter(r=>r.status==='reviewed_candidate_only');const blockedCount=rows.filter(r=>!allowed.includes(r.status)).length;
  return {period:q.period,rows,blockedCount,candidateCount:candidates.length,candidateEmployeeP:candidates.reduce((a,r)=>a+r.employeeP,0),candidateEmployerP:candidates.reduce((a,r)=>a+r.employerP,0),status:'readiness_only',authorization:'not_authorized'};
 }
 @Post('schemes') @Roles('admin')
 async scheme(@CurrentUser() user:JwtPayload,@Body() dto:SchemeDto){
  const trusteeName=dto.trusteeName.trim(),schemeName=dto.schemeName.trim();if(trusteeName.length<2||schemeName.length<2)throw new BadRequestException('Valid scheme and trustee names required');
  try{return await prisma.$transaction(async tx=>{const row=await tx.tier3Scheme.create({data:{trusteeName,schemeName,schemeReference:dto.schemeReference.trim().toUpperCase(),recordedBy:user.sub}});await audit(tx,user,'payroll.tier3.scheme.record',row.id);return row;});}catch(e){conflict(e);}
 }
 @Post('elections') @Roles('admin')
 async election(@CurrentUser() user:JwtPayload,@Body() dto:ElectionDto){
  const reason=dto.reason.trim(),enabled=dto.employeeP>0||dto.employerP>0,memberReference=dto.memberReference?.trim();
  if(reason.length<5||enabled&&(!dto.schemeId||!memberReference)||!enabled&&(dto.schemeId||memberReference))throw new BadRequestException('Positive election requires scheme and member reference; zero election requires neither');
  try{return await prisma.$transaction(async tx=>{
   const [staff,last]=await Promise.all([tx.payrollStaff.findUnique({where:{id:dto.staffId}}),tx.tier3Election.findFirst({where:{staffId:dto.staffId},orderBy:{effectiveMonth:'desc'}})]);
   if(!staff)throw new BadRequestException('Register employee first');if(last&&last.effectiveMonth>=dto.effectiveMonth)throw new BadRequestException('New election must be later than prior version');
   if(enabled){const scheme=await tx.tier3Scheme.findUnique({where:{id:dto.schemeId}});if(!scheme)throw new BadRequestException('Scheme not registered');const other=await tx.tier3Election.findFirst({where:{schemeId:scheme.id,memberReference,staffId:{not:staff.id}}});if(other)throw new ConflictException('Member reference belongs to another employee');}
   const row=await tx.tier3Election.create({data:{staffId:staff.id,schemeId:enabled?dto.schemeId:null,memberReference:enabled?memberReference:null,effectiveMonth:dto.effectiveMonth,employeeP:dto.employeeP,employerP:dto.employerP,reason,recordedBy:user.sub}});await audit(tx,user,'payroll.tier3.election.record',row.id);return {...row,authorization:'not_authorized'};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}
 }
 @Post('schemes/:id/review') @HttpCode(200) @Roles('accountant')
 async reviewScheme(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:ReviewDto){
  const data=reviewFields(dto,user);
  try{return await prisma.$transaction(async tx=>{const scheme=await tx.tier3Scheme.findUnique({where:{id},include:{review:true}});if(!scheme)throw new NotFoundException('Scheme not found');if(!scheme.recordedBy||scheme.recordedBy===user.sub)throw new ForbiddenException('Independent review requires a known distinct recorder');if(scheme.review)throw new ConflictException('Scheme already reviewed');const r=await tx.tier3SchemeReview.create({data:{schemeId:id,...data}});await audit(tx,user,'payroll.tier3.scheme.review',r.id);return {id:r.id,decision:r.decision,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}
 }
 @Post('elections/:id/review') @HttpCode(200) @Roles('accountant')
 async reviewElection(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:ReviewDto){
  const data=reviewFields(dto,user);
  try{return await prisma.$transaction(async tx=>{const e=await tx.tier3Election.findUnique({where:{id},include:{review:true,scheme:{include:{review:true}}}});if(!e)throw new NotFoundException('Election not found');if(e.recordedBy===user.sub)throw new ForbiddenException('Independent reviewer required');if(e.review)throw new ConflictException('Election already reviewed');let basicP:number|null=null,capP:number|null=null;if(dto.decision==='reviewed'&&(e.employeeP>0||e.employerP>0)){if(e.scheme?.review?.decision!=='reviewed'||!e.memberReference)throw new BadRequestException('Scheme review and member evidence required');const salary=await tx.payrollSalaryVersion.findFirst({where:{staffId:e.staffId,effectiveMonth:{lte:e.effectiveMonth}},orderBy:{effectiveMonth:'desc'},include:{amendments:{orderBy:{revision:'desc'},take:1}}});if(!salary)throw new BadRequestException('Applicable salary required');basicP=(salary.amendments[0]??salary).basicP;capP=Number(BigInt(basicP)*1650n/10000n);if(e.employeeP+e.employerP>capP)throw new BadRequestException('Combined contribution exceeds restricted tax-relief ceiling');}const r=await tx.tier3ElectionReview.create({data:{electionId:id,...data,basicP,capP}});await audit(tx,user,'payroll.tier3.election.review',r.id);return {id:r.id,decision:r.decision,basicP,capP,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}
 }

 @Post('elections/:id/period-review') @HttpCode(200) @Roles('accountant')
 async reviewPeriod(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:PeriodReviewDto){
  const data=reviewFields(dto,user);
  try{return await prisma.$transaction(async tx=>{
   const e=await tx.tier3Election.findUnique({where:{id},include:{review:true,scheme:{include:{review:true}}}});
   if(!e)throw new NotFoundException('Election not found');if(e.recordedBy===user.sub)throw new ForbiddenException('Independent reviewer required');
   if(e.review?.decision!=='reviewed'||e.scheme?.review?.decision!=='reviewed'||!e.memberReference||!(e.employeeP||e.employerP)||e.effectiveMonth>dto.period)throw new BadRequestException('Previously reviewed positive election required');
   const current=await tx.tier3Election.findFirst({where:{staffId:e.staffId,effectiveMonth:{lte:dto.period}},orderBy:{effectiveMonth:'desc'}});if(current?.id!==id)throw new ConflictException('Election is not applicable in selected month');
   const salary=await tx.payrollSalaryVersion.findFirst({where:{staffId:e.staffId,effectiveMonth:{lte:dto.period}},orderBy:{effectiveMonth:'desc'},include:{amendments:{orderBy:{revision:'desc'},take:1}}});if(!salary)throw new BadRequestException('Applicable salary required');const basicP=(salary.amendments[0]??salary).basicP,capP=Number(BigInt(basicP)*1650n/10000n);
   if(dto.decision==='reviewed'&&e.employeeP+e.employerP>capP)throw new BadRequestException('Combined contribution exceeds restricted ceiling');
   const r=await tx.tier3PeriodReview.create({data:{...data,electionId:id,period:dto.period,basicP,capP}});await audit(tx,user,'payroll.tier3.period.review',r.id);return {id:r.id,period:r.period,decision:r.decision,basicP,capP,authorization:'not_authorized'};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}
 }

}
