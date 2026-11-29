import {BadRequestException, Body, ConflictException, Controller, Get, Post, Query, HttpCode, UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {IsString,MaxLength,MinLength,Matches,IsArray,ArrayMinSize,ArrayMaxSize,ValidateNested,IsInt,Min,Max,IsIn} from 'class-validator';
import {Type} from 'class-transformer';
import {draftPensionReport} from './tier2-report';
import {regularPayroll} from './payroll-calculation';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
class ProviderDto {
 @IsString() @MinLength(2) @MaxLength(150) name:string;
 @IsString() @MinLength(2) @MaxLength(150) schemeName:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,79}$/) schemeReference:string;
}
class StaffDto {
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/) staffCode:string;
 @IsString() @MinLength(2) @MaxLength(150) name:string;
}
class MembershipDto {
 @IsString() @MaxLength(100) staffId:string;
 @IsString() @MaxLength(100) providerId:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,99}$/) memberId:string;
 @IsString() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) effectiveMonth:string;
}
class EarningsDto {
 @IsString() @MaxLength(100) staffId:string;
 @IsInt() @Min(0) @Max(2147483647) basicP:number;
 @IsInt() @Min(0) @Max(2147483647) cashAllowancesP:number;
}
class StatutoryIdentityDto {
 @IsString() @MaxLength(100) staffId:string;
 @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) effectiveMonth:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{1,79}$/) ssnitNumber:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{1,79}$/) taxpayerReference:string;
}
class EligibilityDto {
 @IsString() @MaxLength(100) staffId:string;
 @Matches(/^2026-(09|10|11|12)$/) effectiveMonth:string;
 @IsIn(['eligible','excluded','requires_review']) status:'eligible'|'excluded'|'requires_review';
 @IsString() @MinLength(5) @MaxLength(300) reason:string;
}
class SalaryDto {
 @IsString() @MaxLength(100) staffId:string;
 @IsString() @Matches(/^2026-(09|10|11|12)$/) effectiveMonth:string;
 @IsInt() @Min(0) @Max(2147483647) basicP:number;
 @IsInt() @Min(0) @Max(2147483647) housingP:number;
 @IsInt() @Min(0) @Max(2147483647) transportP:number;
 @IsInt() @Min(0) @Max(2147483647) otherCashP:number;
}
class SalaryAmendmentDto {
 @IsString() @MaxLength(100) salaryVersionId:string;
 @IsInt() @Min(0) @Max(2147483647) basicP:number;
 @IsInt() @Min(0) @Max(2147483647) housingP:number;
 @IsInt() @Min(0) @Max(2147483647) transportP:number;
 @IsInt() @Min(0) @Max(2147483647) otherCashP:number;
 @IsString() @MinLength(5) @MaxLength(500) reason:string;
}
class SalaryReportQuery {
 @Matches(/^2026-(09|10|11|12)$/) period:string;
}
class ReportDto {
 @Matches(/^2026-(09|10|11|12)$/) period:string;
 @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({each:true}) @Type(()=>EarningsDto) earnings:EarningsDto[];
}
const clean=(s:string)=>{const v=s.trim();if(v.length<2)throw new BadRequestException('Enter a valid name');return v;};
const key=(s:string)=>s.trim().toUpperCase();
function duplicate(error:unknown):never {if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')throw new ConflictException('This reference or assignment already exists');throw error;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,entityId:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'payroll_pension',entityId,detail:'Administrative record change; personal identifiers excluded'}});}
@ApiTags('Payroll pension') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard)
@Controller('payroll/tier2')
export class Tier2Controller {
 @Get() @Roles('admin','accountant')
 async list(){const [providers,staff]=await Promise.all([prisma.tier2Provider.findMany({orderBy:{name:'asc'}}),prisma.payrollStaff.findMany({orderBy:{staffCode:'asc'},include:{memberships:{orderBy:{effectiveMonth:'desc'},include:{provider:true}},salaries:{orderBy:{effectiveMonth:'desc'},include:{amendments:{orderBy:{revision:'desc'}}}},eligibility:{orderBy:{effectiveMonth:'desc'}},statutoryIdentities:{orderBy:{effectiveMonth:'desc'}}}})]);return {providers,staff};}
 @Post('statutory-identities') @Roles('admin')
 async identity(@CurrentUser() user:JwtPayload,@Body() dto:StatutoryIdentityDto){
  try{return await prisma.$transaction(async tx=>{
   const ssnitNumber=key(dto.ssnitNumber),taxpayerReference=key(dto.taxpayerReference);
   const [staff,last,conflict]=await Promise.all([tx.payrollStaff.findUnique({where:{id:dto.staffId}}),tx.payrollStatutoryIdentityVersion.findFirst({where:{staffId:dto.staffId},orderBy:{effectiveMonth:'desc'}}),tx.payrollStatutoryIdentityVersion.findFirst({where:{staffId:{not:dto.staffId},OR:[{ssnitNumber},{taxpayerReference}]},select:{id:true}})]);
   if(!staff)throw new BadRequestException('Register the employee first');
   if(conflict)throw new ConflictException('A statutory reference is already associated with another staff record');
   if(last&&last.effectiveMonth>=dto.effectiveMonth)throw new BadRequestException('New statutory identity must be effective after the previous version');
   const row=await tx.payrollStatutoryIdentityVersion.create({data:{staffId:dto.staffId,effectiveMonth:dto.effectiveMonth,ssnitNumber,taxpayerReference}});await audit(tx,user,'payroll.statutory_identity.record',row.id);return row;
  });}catch(e){duplicate(e);}
 }
 @Post('eligibility') @Roles('admin')
 async eligibility(@CurrentUser() user:JwtPayload,@Body() dto:EligibilityDto){
  if(dto.reason.trim().length<5)throw new BadRequestException('Enter a payroll eligibility reason');
  try{return await prisma.$transaction(async tx=>{
   const [staff,last]=await Promise.all([tx.payrollStaff.findUnique({where:{id:dto.staffId}}),tx.payrollEligibilityVersion.findFirst({where:{staffId:dto.staffId},orderBy:{effectiveMonth:'desc'}})]);
   if(!staff)throw new BadRequestException('Register the employee first');
   if(last&&last.effectiveMonth>=dto.effectiveMonth)throw new BadRequestException('Eligibility changes must be effective after the previous record');
   const row=await tx.payrollEligibilityVersion.create({data:{...dto,reason:dto.reason.trim(),recordedBy:user.sub}});await audit(tx,user,'payroll.eligibility.record',row.id);return row;
  });}catch(e){duplicate(e);}
 }
 @Post('salaries') @Roles('admin')
 async salary(@CurrentUser() user:JwtPayload,@Body() dto:SalaryDto){
  try{regularPayroll({period:dto.effectiveMonth,basicP:dto.basicP,cashAllowancesP:dto.housingP+dto.transportP+dto.otherCashP});}catch{throw new BadRequestException('Salary inputs require review under the supported monthly policy');}
  try{return await prisma.$transaction(async tx=>{
   const [staff,last]=await Promise.all([tx.payrollStaff.findUnique({where:{id:dto.staffId}}),tx.payrollSalaryVersion.findFirst({where:{staffId:dto.staffId},orderBy:{effectiveMonth:'desc'}})]);
   if(!staff)throw new BadRequestException('Register the employee first');
   if(last&&dto.effectiveMonth<=last.effectiveMonth)throw new BadRequestException('New salary version must be effective after the existing version');
   const row=await tx.payrollSalaryVersion.create({data:dto});await audit(tx,user,'payroll.salary.version.create',row.id);return row;
  });}catch(e){duplicate(e);}
 }
 @Post('salary-amendments') @Roles('admin')
 async amendSalary(@CurrentUser() user:JwtPayload,@Body() dto:SalaryAmendmentDto){
  const reason=dto.reason.trim();if(reason.length<5)throw new BadRequestException('Enter a correction reason');
  try{return await prisma.$transaction(async tx=>{
   const base=await tx.payrollSalaryVersion.findUnique({where:{id:dto.salaryVersionId},include:{amendments:{orderBy:{revision:'desc'},take:1}}});
   if(!base)throw new BadRequestException('Salary version not found');
   const {basicP,housingP,transportP,otherCashP}=dto;
   try{regularPayroll({period:base.effectiveMonth,basicP,cashAllowancesP:housingP+transportP+otherCashP});}catch{throw new BadRequestException('Corrected salary requires policy review');}
   const row=await tx.payrollSalaryAmendment.create({data:{salaryVersionId:base.id,revision:(base.amendments[0]?.revision??0)+1,basicP,housingP,transportP,otherCashP,reason,recordedBy:user.sub}});
   await audit(tx,user,'payroll.salary.amend',row.id);return row;
  });}catch(e){duplicate(e);}
 }
 @Get('stored-draft-report') @Roles('admin','accountant')
 async storedReport(@Query() query:SalaryReportQuery){
  const staff=await prisma.payrollStaff.findMany({take:501,orderBy:{staffCode:'asc'},include:{memberships:{include:{provider:true}},salaries:{where:{effectiveMonth:{lte:query.period}},orderBy:{effectiveMonth:'desc'},take:1,include:{amendments:{orderBy:{revision:'desc'},take:1}}}}});
  if(staff.length>500)throw new BadRequestException('Roster exceeds reviewed draft report size');
  const missingSalary=staff.filter(s=>!s.salaries[0]).map(s=>({staffId:s.id,staffCode:s.staffCode,name:s.name}));
  const earnings=staff.flatMap(s=>{const base=s.salaries[0];const v=base?.amendments[0]??base;return v?[{staffId:s.id,basicP:v.basicP,cashAllowancesP:v.housingP+v.transportP+v.otherCashP}]:[];});
  if(!earnings.length)return {period:query.period,status:'draft_not_approved',scope:'registered_roster',staffCount:0,registeredCount:staff.length,missingSalary,missingMembershipCount:0,totalTier2P:0,unassignedTier2P:0,providers:[],rows:[]};
  try{return {...draftPensionReport(query.period,staff,earnings),scope:'registered_roster',registeredCount:staff.length,missingSalary};}catch{throw new BadRequestException('Stored earnings require reconciliation');}
 }
 @Post('draft-report') @HttpCode(200) @Roles('admin','accountant')
 async report(@Body() dto:ReportDto){const staff=await prisma.payrollStaff.findMany({where:{id:{in:dto.earnings.map(e=>e.staffId)}},include:{memberships:{include:{provider:true}}}});try{return draftPensionReport(dto.period,staff,dto.earnings);}catch{throw new BadRequestException('Invalid draft roster, period or earnings');}}
 @Post('providers') @Roles('admin')
 async provider(@CurrentUser() user:JwtPayload,@Body() dto:ProviderDto){try{return await prisma.$transaction(async tx=>{const row=await tx.tier2Provider.create({data:{name:clean(dto.name),schemeName:clean(dto.schemeName),schemeReference:key(dto.schemeReference)}});await audit(tx,user,'payroll.tier2.provider.create',row.id);return row;});}catch(e){duplicate(e);}}
 @Post('staff') @Roles('admin')
 async staff(@CurrentUser() user:JwtPayload,@Body() dto:StaffDto){try{return await prisma.$transaction(async tx=>{const row=await tx.payrollStaff.create({data:{staffCode:key(dto.staffCode),name:clean(dto.name)}});await audit(tx,user,'payroll.staff.create',row.id);return row;});}catch(e){duplicate(e);}}
 @Post('memberships') @Roles('admin')
 async membership(@CurrentUser() user:JwtPayload,@Body() dto:MembershipDto){try{return await prisma.$transaction(async tx=>{const [staff,provider,last]=await Promise.all([tx.payrollStaff.findUnique({where:{id:dto.staffId}}),tx.tier2Provider.findUnique({where:{id:dto.providerId}}),tx.tier2Membership.findFirst({where:{staffId:dto.staffId},orderBy:{effectiveMonth:'desc'}})]);if(!staff||!provider)throw new BadRequestException('Select a registered employee and scheme');if(last&&dto.effectiveMonth<=last.effectiveMonth)throw new BadRequestException('New assignment must be later than the previous assignment');const row=await tx.tier2Membership.create({data:{staffId:staff.id,providerId:provider.id,memberId:key(dto.memberId),effectiveMonth:dto.effectiveMonth}});await audit(tx,user,'payroll.tier2.membership.assign',row.id);return row;});}catch(e){duplicate(e);}}
}
