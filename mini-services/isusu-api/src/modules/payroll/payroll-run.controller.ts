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
import {verifyRunSnapshot} from './verify-run-snapshot';
import {draftRemittance} from './draft-remittance';
import {draftAccrual} from './draft-accrual';
import {statutorySummary} from './statutory-summary';
import {draftPayslip,PayrollSnapshot} from './draft-payslip';
import {voluntaryPayroll,voluntaryPolicyId,VoluntaryElectionSnapshot} from './voluntary-payroll';
import {payrollPolicy} from './payroll-calculation';
class CreateRunDto {@Matches(/^2026-(09|10|11|12)$/) period:string;}
class CorrectionDto {@IsString() @MinLength(5) @MaxLength(500) reason:string;}
class ReviewRunDto {@IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';@IsString() @MinLength(5) @MaxLength(500) note:string;}
async function findRun(tx:Prisma.TransactionClient,id:string){
 const original=await tx.payrollDraftRun.findUnique({where:{id}});
 if(original)return {...original,rootId:original.id,revision:1,supersedesId:null,correctionReason:null,kind:'original' as const};
 const correction=await tx.payrollDraftCorrection.findUnique({where:{id}});
 return correction?{...correction,kind:'correction' as const}:null;
}
const fields=['grossP','employeePensionP','employerPensionP','tier1P','tier2P','payeP','netP','employerCostP','employeeTier3P','employerTier3P','tier3P'] as const;
@ApiTags('Payroll draft runs') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard)
@Controller('payroll/runs')
export class PayrollRunController {
 @Get() @Roles('admin','accountant')
 async list(){const [originals,corrections]=await Promise.all([prisma.payrollDraftRun.findMany(),prisma.payrollDraftCorrection.findMany()]);const superseded=new Set(corrections.map(c=>c.supersedesId));return [...originals.map(r=>({...r,revision:1,rootId:r.id,supersedesId:null})),...corrections].sort((a,b)=>b.period.localeCompare(a.period)||b.revision-a.revision).map(({snapshotJson,reviewNote,...r})=>({...r,superseded:superseded.has(r.id)}));}
 @Get(':id') @Roles('admin','accountant')
 async detail(@Param('id') id:string){const r=await findRun(prisma,id);if(!r)throw new NotFoundException('Draft run not found');const {snapshotJson,...meta}=r;return {...meta,snapshot:JSON.parse(snapshotJson)};}
 @Get(':id/remittance-detail') @Roles('admin','accountant')
 async remittance(@Param('id') id:string){const run=await findRun(prisma,id);if(!run)throw new NotFoundException('Draft run not found');try{return draftRemittance(JSON.parse(run.snapshotJson) as PayrollSnapshot,run);}catch{throw new BadRequestException('Draft remittance detail requires reconciliation');}}
 @Get(':id/accrual-preview') @Roles('admin','accountant')
 async accrual(@Param('id') id:string){const run=await findRun(prisma,id);if(!run)throw new NotFoundException('Draft run not found');try{return draftAccrual(JSON.parse(run.snapshotJson) as PayrollSnapshot,run);}catch{throw new BadRequestException('Proposed payroll accrual requires reconciliation');}}
 @Get(':id/statutory-summary') @Roles('admin','accountant')
 async statutory(@Param('id') id:string){const run=await findRun(prisma,id);if(!run)throw new NotFoundException('Draft run not found');try{return statutorySummary(JSON.parse(run.snapshotJson) as PayrollSnapshot,run);}catch{throw new BadRequestException('Statutory calculations require reconciliation');}}
 @Get(':id/payslips/:staffId') @Roles('admin','accountant')
 async payslip(@Param('id') id:string,@Param('staffId') staffId:string){
  const run=await findRun(prisma,id);if(!run)throw new NotFoundException('Draft run not found');
  let slip:ReturnType<typeof draftPayslip>;
  try{slip=draftPayslip(JSON.parse(run.snapshotJson) as PayrollSnapshot,run,staffId);}catch{throw new BadRequestException('Saved calculation requires reconciliation');}
  if(!slip)throw new NotFoundException('Staff not in this run');return slip;
 }
 @Post() @Roles('admin')
 async prepare(@CurrentUser() user:JwtPayload,@Body() dto:CreateRunDto){return this.createRun(user,dto.period);}
 @Post(':id/correct') @Roles('admin')
 async correct(@Param('id') id:string,@CurrentUser() user:JwtPayload,@Body() dto:CorrectionDto){
  const reason=dto.reason.trim();if(reason.length<5)throw new BadRequestException('Enter a correction reason');
  return this.createRun(user,undefined,{id,reason});
 }
 private async createRun(user:JwtPayload,requestedPeriod?:string,correction?:{id:string;reason:string}){
  try{return await prisma.$transaction(async tx=>{
   const prior=correction?await findRun(tx,correction.id):null;
   if(correction&&!prior)throw new NotFoundException('Draft run not found');
   if(prior&&(prior.status!=='rejected'||await tx.payrollDraftCorrection.findUnique({where:{supersedesId:prior.id}})))throw new ConflictException('Only the latest rejected draft can be replaced');
   const period=prior?.period??requestedPeriod;if(!period)throw new BadRequestException('Missing payroll month');
   const staff=await tx.payrollStaff.findMany({take:501,orderBy:{staffCode:'asc'},include:{memberships:{include:{provider:true}},salaries:{where:{effectiveMonth:{lte:period}},orderBy:{effectiveMonth:'desc'},take:1,include:{amendments:{orderBy:{revision:'desc'},take:1}}},eligibility:{where:{effectiveMonth:{lte:period}},orderBy:{effectiveMonth:'desc'},take:1},statutoryIdentities:{where:{effectiveMonth:{lte:period}},orderBy:{effectiveMonth:'desc'},take:1},tier3Elections:{where:{effectiveMonth:{lte:period}},orderBy:{effectiveMonth:'desc'},take:1,include:{review:true,periodReviews:{where:{period},take:1},scheme:{include:{review:true}}}}}});
   if(!staff.length||staff.length>500)throw new BadRequestException('Register a reviewed roster of 1–500 employees first');
   if(staff.some(s=>!s.eligibility[0]||s.eligibility[0].status==='requires_review'))throw new BadRequestException('Each registered employee requires resolved payroll eligibility for the selected month');
   const included=staff.filter(s=>s.eligibility[0].status==='eligible');
   if(!included.length)throw new BadRequestException('No eligible employees in the selected month');
   if(included.some(s=>!s.salaries[0]))throw new BadRequestException('Every registered employee needs an applicable salary structure');
   const earnings=included.map(s=>{const base=s.salaries[0];const v=base.amendments[0]??base;return {staffId:s.id,basicP:v.basicP,cashAllowancesP:v.housingP+v.transportP+v.otherCashP};});
   let report:ReturnType<typeof draftPensionReport>;try{report=draftPensionReport(period,included,earnings);}catch{throw new BadRequestException('Roster calculation failed');}
   if(report.missingMembershipCount)throw new BadRequestException('Every employee needs an applicable Tier 2 membership');
   const rows=report.rows.map(row=>{const e=included.find(s=>s.id===row.staffId)!.tier3Elections[0];let voluntaryElection:VoluntaryElectionSnapshot|null=null;
    if(e){if(e.review?.decision!=='reviewed')throw new BadRequestException('Applicable voluntary pension election requires independent review');if(e.employeeP||e.employerP){const review=e.periodReviews[0]??e.review;if(review.decision!=='reviewed'||e.scheme?.review?.decision!=='reviewed'||!e.memberReference||review.basicP===null)throw new BadRequestException('Voluntary scheme or salary evidence requires review');voluntaryElection={electionId:e.id,reviewId:review.id,schemeReviewId:e.scheme.review.id,schemeReference:e.scheme.schemeReference,schemeName:e.scheme.schemeName,trusteeName:e.scheme.trusteeName,memberReference:e.memberReference,employeeP:e.employeeP,employerP:e.employerP,reviewedBasicP:review.basicP,policyId:voluntaryPolicyId};}}
    try{return {...row,...voluntaryPayroll(row,voluntaryElection),voluntaryElection};}catch{throw new BadRequestException('Voluntary pension contribution requires salary or ceiling review');}
   });
   const totals=Object.fromEntries(fields.map(f=>[f,rows.reduce((sum,r)=>sum+r[f],0)])) as Record<typeof fields[number],number>;
   if(Object.values(totals).some(n=>!Number.isSafeInteger(n))||totals.netP+totals.payeP+totals.tier1P+totals.tier2P+totals.tier3P!==totals.employerCostP)throw new BadRequestException('Payroll totals do not reconcile');
   const snapshot={...report,rows,voluntaryPolicyId,sourceTier3Elections:included.map(s=>({staffId:s.id,electionId:s.tier3Elections[0]?.id??null,reviewId:s.tier3Elections[0]?.periodReviews[0]?.id??s.tier3Elections[0]?.review?.id??null})),scope:'eligible_registered_roster',totals,statutoryIdentitySnapshot:included.map(s=>({staffId:s.id,identityVersionId:s.statutoryIdentities[0]?.id??null,ssnitNumber:s.statutoryIdentities[0]?.ssnitNumber??null,taxpayerReference:s.statutoryIdentities[0]?.taxpayerReference??null,verification:'unverified'})),eligibilitySnapshot:staff.map(s=>({staffId:s.id,staffCode:s.staffCode,status:s.eligibility[0].status,eligibilityVersionId:s.eligibility[0].id})),sourceSalaryVersions:included.map(s=>({staffId:s.id,salaryVersionId:s.salaries[0].id,salaryAmendmentId:s.salaries[0].amendments[0]?.id??null})),limitation:'Draft arithmetic only; employment eligibility and statutory policy require review. Not authorized to post or pay.'};
   const data={period,policyId:payrollPolicy.id,preparedBy:user.sub,snapshotJson:JSON.stringify(snapshot)};
   const run=prior&&correction?await tx.payrollDraftCorrection.create({data:{...data,rootId:prior.rootId,supersedesId:prior.id,revision:prior.revision+1,correctionReason:correction.reason}}):await tx.payrollDraftRun.create({data});
   await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:prior?'payroll.run.correct':'payroll.run.prepare',entityType:'payroll_run',entityId:run.id,detail:JSON.stringify({supersedesId:prior?.id??null,authorization:'no financial posting'})}});
   return {id:run.id,period:run.period,status:run.status,revision:prior?prior.revision+1:1};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Payroll records changed or a draft already exists; reload before retrying');throw e;}
 }
 @Post(':id/review') @HttpCode(200) @Roles('accountant')
 async review(@Param('id') id:string,@CurrentUser() user:JwtPayload,@Body() dto:ReviewRunDto){
  const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Enter a review note');
  return prisma.$transaction(async tx=>{const r=await findRun(tx,id);if(!r)throw new NotFoundException('Draft run not found');if(r.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');if(r.status!=='draft')throw new ConflictException('Run already reviewed');if(dto.decision==='reviewed'){try{verifyRunSnapshot(JSON.parse(r.snapshotJson),r);}catch{throw new BadRequestException('Saved payroll snapshot does not reconcile; reject and correct the draft');}}const data={status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),reviewNote:note};const changed=r.kind==='original'?await tx.payrollDraftRun.updateMany({where:{id,status:'draft'},data}):await tx.payrollDraftCorrection.updateMany({where:{id,status:'draft'},data});if(changed.count!==1)throw new ConflictException('Run changed during review');await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'payroll.run.review',entityType:'payroll_run',entityId:id,detail:JSON.stringify({decision:dto.decision})}});return {id,status:dto.decision,authorization:'not_authorized_to_post_or_pay'};});
 }
}
