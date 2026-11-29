import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataStoreService } from '../../data/data-store.service';
import { prisma, toP, toGhs } from '../../data/persistence';
import { JournalService } from '../../data/journal.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {planCycle} from './cycle-plan';
import { assessPayout } from './payout-readiness';
import { ContributeDto, PayoutReadinessDto, CyclePlanDto } from './dto/contribute.dto';

// Ghana uses UTC year-round. Weekly period begins Monday; a provisional
// fixed-contribution policy until an approved group schedule is implemented.
export function contributionPeriod(date:Date, frequency:string):string {
  const d=new Date(date.getTime());
  if(frequency==='weekly') d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
  else if(frequency!=='daily') throw new BadRequestException('Unsupported contribution frequency');
  return d.toISOString().slice(0,10);
}

@ApiTags('Susu')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('susu')
export class SusuController {
  constructor(private readonly store:DataStoreService,private readonly journal:JournalService) {}

  @Get('groups')
  @ApiOperation({summary:'List active memberships of the authenticated user'})
  async groups(@CurrentUser('sub') userId:string) {
    const rows=await prisma.susuMembership.findMany({where:{userId,status:'active'},include:{group:true},orderBy:{groupId:'asc'}});
    return rows.map(({group:g,role})=>({id:g.id,name:g.name,description:g.description,contributionFrequency:g.contributionFrequency,contributionAmount:toGhs(g.contributionAmountP),memberCount:g.memberCount,currentRound:g.currentRound,totalRounds:g.totalRounds,nextPayoutDate:g.nextPayoutDate??'',myRole:role,status:g.status}));
  }

  @Get('contributions')
  contributions(@CurrentUser('sub') userId:string) {return this.store.listContributionsFor(userId);}

  @Get('groups/:id/planning-roster')
  async planningRoster(@CurrentUser() user:{sub:string;role:string},@Param('id') id:string){
    if(user.role!=='treasurer')throw new ForbiddenException('Treasurer access required');
    return prisma.$transaction(async tx=>{
      const m=await tx.susuMembership.findUnique({where:{groupId_userId:{groupId:id,userId:user.sub}},include:{group:true}});
      if(!m||m.status!=='active'||m.role!=='treasurer')throw new NotFoundException('Managed group not found');
      const members=await tx.susuMembership.findMany({where:{groupId:id,status:'active',user:{role:'customer'}},select:{user:{select:{id:true,name:true}}},orderBy:{userId:'asc'}});
      const g=m.group;
      const prior=await tx.contribution.count({where:{groupId:id}});
      return {groupId:id,name:g.name,memberCount:g.memberCount,totalRounds:g.totalRounds,currentRound:g.currentRound,frequency:g.contributionFrequency,amountP:g.contributionAmountP,members:members.map(v=>v.user),canPlan:g.status==='active'&&g.currentRound===1&&prior===0&&members.length===g.memberCount&&g.totalRounds===g.memberCount&&members.length>=2&&members.length<=100,authorization:'not_authorized'};
    });
  }

  @Post('cycle-plan-preview') @HttpCode(200)
  async cyclePreview(@CurrentUser() user:{sub:string;role:string},@Body() dto:CyclePlanDto){
    const roster=await this.planningRoster(user,dto.groupId);
    if(!roster.canPlan)throw new BadRequestException('Group is not ready for new cycle planning; reconcile roster and prior collections');
    try{return {...planCycle({members:roster.members.map(m=>m.id),order:dto.order,memberCount:roster.memberCount,totalRounds:roster.totalRounds,frequency:roster.frequency,amountP:roster.amountP,firstPeriod:dto.firstPeriod,periodsPerRound:dto.periodsPerRound,today:new Date().toISOString().slice(0,10)}),groupId:roster.groupId,status:'preview_not_saved'};}catch(e){throw new BadRequestException(e instanceof Error?e.message:'Invalid plan');}
  }

  @Post('payout-readiness')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({summary:'Assess proposed payout schedule; does not authorize or transfer funds'})
  async payoutReadiness(@CurrentUser() user:{sub:string;role:string},@Body() dto:PayoutReadinessDto) {
    if(user.role!=='treasurer') throw new ForbiddenException('Treasurer access required');
    return prisma.$transaction(async tx=>{
      const membership=await tx.susuMembership.findUnique({where:{groupId_userId:{groupId:dto.groupId,userId:user.sub}},include:{group:true}});
      if(!membership||membership.status!=='active'||membership.role!=='treasurer') throw new NotFoundException('Managed group not found');
      const g=membership.group;
      if(g.status!=='active'||g.currentRound<1||g.currentRound>g.totalRounds) throw new BadRequestException('Group not eligible for review');
      const members=await tx.susuMembership.findMany({where:{groupId:g.id,status:'active',user:{role:'customer'}},select:{userId:true}});
      const rows=await tx.contribution.findMany({where:{groupId:g.id,round:g.currentRound}});
      const refs=rows.flatMap(r=>r.transactionRef?[r.transactionRef]:[]);
      const entries=rows.flatMap(r=>r.journalEntryNo?[r.journalEntryNo]:[]);
      const [txns,journals]=await Promise.all([tx.txn.findMany({where:{reference:{in:refs}}}),tx.journalEntry.findMany({where:{entryNo:{in:entries}},include:{lines:true}})]);
      const txByRef=new Map(txns.map(t=>[t.reference,t]));const journalByRef=new Map(journals.map(j=>[j.entryNo,j]));
      const evidence=rows.map(r=>{
        const t=txByRef.get(r.transactionRef||''),j=journalByRef.get(r.journalEntryNo||'');
        const verified=!!t&&!!j&&r.status==='paid'&&t.userId===r.memberId&&t.type==='susu_contribution'&&t.status==='completed'&&t.amountP===r.amountP&&j.source==='susu_contribution'&&j.lines.length===2&&j.lines.some(l=>l.account==='2030 Member Wallet Liability'&&l.debitP===r.amountP&&l.creditP===0)&&j.lines.some(l=>l.account==='2010 Member Savings Deposits (Susu)'&&l.creditP===r.amountP&&l.debitP===0);
        return {memberId:r.memberId,periodKey:r.periodKey,amountP:r.amountP,verified,receiptId:r.id};
      });
      const assessment=assessPayout({members:members.map(m=>m.userId),expectedMemberCount:g.memberCount,periods:dto.periods,frequency:g.contributionFrequency,beneficiary:dto.beneficiaryId,amountP:g.contributionAmountP,receipts:evidence,today:new Date().toISOString().slice(0,10)});
      const {receiptIds,...result}=assessment;
      return {...result,groupId:g.id,round:g.currentRound,verifiedReceiptCount:receiptIds.length,authorization:'not_authorized',scheduleStatus:'proposed_not_approved'};
    });
  }

  @Post('contribute')
  @HttpCode(HttpStatus.CREATED)
  async contribute(@CurrentUser() user:{sub:string;name:string;role:string},@Body() dto:ContributeDto) {
    if(user.role!=='customer') throw new ForbiddenException('Self contribution requires a customer account');
    return prisma.$transaction(async tx=>{
      const membership=await tx.susuMembership.findUnique({where:{groupId_userId:{groupId:dto.groupId,userId:user.sub}},include:{group:true}});
      if(!membership||membership.status!=='active') throw new NotFoundException('Active group membership not found');
      const group=membership.group;
      const amountP=toP(dto.amount);
      const prior=await tx.contribution.findUnique({where:{groupId_memberId_requestId:{groupId:group.id,memberId:user.sub,requestId:dto.requestId}}});
      if(prior){
        if(prior.amountP!==amountP) throw new BadRequestException('Request ID already used with a different amount');
        return {contribution:prior,replayed:true};
      }
      if(group.status!=='active'||group.currentRound<1||group.currentRound>group.totalRounds) throw new BadRequestException('Group not collecting');
      if(amountP!==group.contributionAmountP||amountP<=0) throw new BadRequestException('Contribution must equal the scheduled amount');
      const now=new Date(), periodKey=contributionPeriod(now,group.contributionFrequency);
      const periodStart=new Date(periodKey+'T00:00:00Z');
      const periodEnd=new Date(periodStart.getTime()+(group.contributionFrequency==='weekly'?7:1)*86400000);
      const existing=await tx.contribution.findFirst({where:{groupId:group.id,memberId:user.sub,round:group.currentRound,OR:[{periodKey},{periodKey:null,date:{gte:periodStart,lt:periodEnd},status:'paid'}]}});
      if(existing) throw new BadRequestException('Scheduled contribution already paid');
      const reference='SUSU-'+group.id+'-'+user.sub+'-'+dto.requestId;
      const txn=await this.store.debit(user.sub,dto.amount,{type:'susu_contribution',description:'Scheduled susu contribution',reference,category:'Susu'},tx);
      const journal=await this.journal.post(user.name,'Wallet-funded susu contribution','susu_contribution',[{account:'2030 Member Wallet Liability',debit:dto.amount},{account:'2010 Member Savings Deposits (Susu)',credit:dto.amount}],user.sub,tx);
      const row=await tx.contribution.create({data:{groupId:group.id,groupName:group.name,memberId:user.sub,memberName:user.name,amountP,date:now,status:'paid',collectedByName:'Self Payment',round:group.currentRound,periodKey,requestId:dto.requestId,transactionRef:reference,journalEntryNo:journal.entryNo}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'susu.contribute',entityType:'susu_group',entityId:group.id,detail:JSON.stringify({receiptId:row.id,amountP,periodKey,round:row.round,reference,journal:journal.entryNo})}});
      return {contribution:row,transaction:txn,replayed:false};
    });
  }
}
