import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,NotFoundException,Param,Post,UseGuards,HttpCode} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {IsString,Matches,MinLength,MaxLength,IsIn} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {draftPensionReport} from './tier2-report';
import {statutorySummary} from './statutory-summary';
import {draftPayslip,PayrollSnapshot} from './draft-payslip';
import {payrollPolicy} from './payroll-calculation';
class CreateRunDto {@Matches(/^2026-(09|10|11|12)$/) period:string;}
class ReviewRunDto {@IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';@IsString() @MinLength(5) @MaxLength(500) note:string;}
const fields=['grossP','employeePensionP','employerPensionP','tier1P','tier2P','payeP','netP','employerCostP'] as const;
@ApiTags('Payroll draft runs') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard)
@Controller('payroll/runs')
export class PayrollRunController {
 @Get() @Roles('admin','accountant')
 async list(){return prisma.payrollDraftRun.findMany({orderBy:{period:'desc'},select:{id:true,period:true,status:true,policyId:true,preparedBy:true,reviewedBy:true,reviewedAt:true,createdAt:true}});}
 @Get(':id') @Roles('admin','accountant')
 async detail(@Param('id') id:string){const r=await prisma.payrollDraftRun.findUnique({where:{id}});if(!r)throw new NotFoundException('Draft run not found');const {snapshotJson,...meta}=r;return {...meta,snapshot:JSON.parse(snapshotJson)};}
 @Get(':id/statutory-summary') @Roles('admin','accountant')
 async statutory(@Param('id') id:string){const run=await prisma.payrollDraftRun.findUnique({where:{id}});if(!run)throw new NotFoundException('Draft run not found');try{return statutorySummary(JSON.parse(run.snapshotJson) as PayrollSnapshot,run);}catch{throw new BadRequestException('Statutory calculations require reconciliation');}}
 @Get(':id/payslips/:staffId') @Roles('admin','accountant')
 async payslip(@Param('id') id:string,@Param('staffId') staffId:string){
  const run=await prisma.payrollDraftRun.findUnique({where:{id}});if(!run)throw new NotFoundException('Draft run not found');
  let slip:ReturnType<typeof draftPayslip>;
  try{slip=draftPayslip(JSON.parse(run.snapshotJson) as PayrollSnapshot,run,staffId);}catch{throw new BadRequestException('Saved calculation requires reconciliation');}
  if(!slip)throw new NotFoundException('Staff not in this run');return slip;
 }
 @Post() @Roles('admin')
 async prepare(@CurrentUser() user:JwtPayload,@Body() dto:CreateRunDto){
  try{return await prisma.$transaction(async tx=>{
   const staff=await tx.payrollStaff.findMany({take:501,orderBy:{staffCode:'asc'},include:{memberships:{include:{provider:true}},salaries:{where:{effectiveMonth:{lte:dto.period}},orderBy:{effectiveMonth:'desc'},take:1},eligibility:{where:{effectiveMonth:{lte:dto.period}},orderBy:{effectiveMonth:'desc'},take:1},statutoryIdentities:{where:{effectiveMonth:{lte:dto.period}},orderBy:{effectiveMonth:'desc'},take:1}}});
   if(!staff.length||staff.length>500)throw new BadRequestException('Register a reviewed roster of 1–500 employees first');
   if(staff.some(s=>!s.eligibility[0]||s.eligibility[0].status==='requires_review'))throw new BadRequestException('Each registered employee requires resolved payroll eligibility for the selected month');
   const included=staff.filter(s=>s.eligibility[0].status==='eligible');
   if(!included.length)throw new BadRequestException('No eligible employees in the selected month');
   if(included.some(s=>!s.salaries[0]))throw new BadRequestException('Every registered employee needs an applicable salary structure');
   const earnings=included.map(s=>{const v=s.salaries[0];return {staffId:s.id,basicP:v.basicP,cashAllowancesP:v.housingP+v.transportP+v.otherCashP};});
   let report:ReturnType<typeof draftPensionReport>;try{report=draftPensionReport(dto.period,included,earnings);}catch{throw new BadRequestException('Roster calculation failed');}
   if(report.missingMembershipCount)throw new BadRequestException('Every employee needs an applicable Tier 2 membership');
   const totals=Object.fromEntries(fields.map(f=>[f,report.rows.reduce((sum,r)=>sum+r[f],0)])) as Record<typeof fields[number],number>;
   if(Object.values(totals).some(n=>!Number.isSafeInteger(n))||totals.netP+totals.payeP+totals.tier1P+totals.tier2P!==totals.employerCostP)throw new BadRequestException('Payroll totals do not reconcile');
   const snapshot={...report,scope:'eligible_registered_roster',totals,statutoryIdentitySnapshot:included.map(s=>({staffId:s.id,identityVersionId:s.statutoryIdentities[0]?.id??null,ssnitNumber:s.statutoryIdentities[0]?.ssnitNumber??null,taxpayerReference:s.statutoryIdentities[0]?.taxpayerReference??null,verification:'unverified'})),eligibilitySnapshot:staff.map(s=>({staffId:s.id,staffCode:s.staffCode,status:s.eligibility[0].status,eligibilityVersionId:s.eligibility[0].id})),sourceSalaryVersions:included.map(s=>({staffId:s.id,salaryVersionId:s.salaries[0].id})),limitation:'Draft arithmetic only; employment eligibility and statutory policy require review. Not authorized to post or pay.'};
   const run=await tx.payrollDraftRun.create({data:{period:dto.period,policyId:payrollPolicy.id,preparedBy:user.sub,snapshotJson:JSON.stringify(snapshot)}});
   await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'payroll.run.prepare',entityType:'payroll_run',entityId:run.id,detail:'Draft snapshot created; no financial posting'}});
   return {id:run.id,period:run.period,status:run.status};
  });}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')throw new ConflictException('A draft already exists for this month');throw e;}
 }
 @Post(':id/review') @HttpCode(200) @Roles('accountant')
 async review(@Param('id') id:string,@CurrentUser() user:JwtPayload,@Body() dto:ReviewRunDto){
  const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Enter a review note');
  return prisma.$transaction(async tx=>{const r=await tx.payrollDraftRun.findUnique({where:{id}});if(!r)throw new NotFoundException('Draft run not found');if(r.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');if(r.status!=='draft')throw new ConflictException('Run already reviewed');const changed=await tx.payrollDraftRun.updateMany({where:{id,status:'draft'},data:{status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),reviewNote:note}});if(changed.count!==1)throw new ConflictException('Run changed during review');await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'payroll.run.review',entityType:'payroll_run',entityId:id,detail:JSON.stringify({decision:dto.decision})}});return {id,status:dto.decision,authorization:'not_authorized_to_post_or_pay'};});
 }
}
