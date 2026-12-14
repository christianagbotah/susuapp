import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpStatus, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataStoreService } from '../../data/data-store.service';
import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import { prisma, toP, toGhs } from '../../data/persistence';
import { JournalService } from '../../data/journal.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {planCycle,reconcileCycleSnapshot,scheduledRound} from './cycle-plan';
import {collectionPeriod,verifiedCollection} from './contribution-evidence';
import { assessPayout } from './payout-readiness';
import { ContributeDto, PayoutReadinessDto, CyclePlanDto, SaveCyclePlanDto, ReviewCyclePlanDto, AuthorizeCycleScheduleDto, PreparePayoutDto } from './dto/contribute.dto';

// Ghana uses UTC year-round. Weekly period begins Monday; a provisional
// fixed-contribution policy until an approved group schedule is implemented.
export function contributionPeriod(date:Date, frequency:string):string {
  try{return collectionPeriod(date,frequency);}catch{throw new BadRequestException('Unsupported contribution period');}
}

@ApiTags('Susu')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('susu')
export class SusuController {
  constructor(private readonly store:DataStoreService,private readonly journal:JournalService) {}

  @Get('admin-directory')
  @ApiOperation({summary:'Bounded recorded group directory for the institution administrator'})
  async adminDirectory(@CurrentUser() user:{sub:string;role:string}){
    if(user.role!=='admin')throw new ForbiddenException('Administrator access required');
    return prisma.$transaction(async tx=>{
      const rows=await tx.susuGroup.findMany({orderBy:[{name:'asc'},{id:'asc'}],take:201,select:{id:true,name:true,contributionFrequency:true,contributionAmountP:true,memberCount:true,status:true}});
      return {scope:'recorded_institution_group_directory_only',asOf:new Date().toISOString(),hasMore:rows.length>200,rows:rows.slice(0,200).map(({contributionAmountP,...g})=>({...g,contributionAmount:toGhs(contributionAmountP)}))};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }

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
    return prisma.$transaction(tx=>this.readPlanningRoster(tx,user,id));
  }

  private async readPlanningRoster(tx:Prisma.TransactionClient,user:{sub:string;role:string},id:string){
      if(user.role!=='treasurer')throw new ForbiddenException('Treasurer access required');
      const m=await tx.susuMembership.findUnique({where:{groupId_userId:{groupId:id,userId:user.sub}},include:{group:true}});
      if(!m||m.status!=='active'||m.role!=='treasurer')throw new NotFoundException('Managed group not found');
      const members=await tx.susuMembership.findMany({where:{groupId:id,status:'active',user:{role:'customer'}},select:{user:{select:{id:true,name:true}}},orderBy:{userId:'asc'}});
      const g=m.group;
      const prior=await tx.contribution.count({where:{groupId:id}});
      return {groupId:id,name:g.name,memberCount:g.memberCount,totalRounds:g.totalRounds,currentRound:g.currentRound,frequency:g.contributionFrequency,amountP:g.contributionAmountP,members:members.map(v=>v.user),canPlan:g.status==='active'&&g.currentRound===1&&prior===0&&members.length===g.memberCount&&g.totalRounds===g.memberCount&&members.length>=2&&members.length<=100,authorization:'not_authorized'};
  }

  @Post('cycle-plan-preview') @HttpCode(200)
  async cyclePreview(@CurrentUser() user:{sub:string;role:string},@Body() dto:CyclePlanDto){
    const roster=await this.planningRoster(user,dto.groupId);
    if(!roster.canPlan)throw new BadRequestException('Group is not ready for new cycle planning; reconcile roster and prior collections');
    try{return {...planCycle({members:roster.members.map(m=>m.id),order:dto.order,memberCount:roster.memberCount,totalRounds:roster.totalRounds,frequency:roster.frequency,amountP:roster.amountP,firstPeriod:dto.firstPeriod,periodsPerRound:dto.periodsPerRound,today:new Date().toISOString().slice(0,10)}),groupId:roster.groupId,status:'preview_not_saved'};}catch(e){throw new BadRequestException(e instanceof Error?e.message:'Invalid plan');}
  }

  @Get('cycle-drafts')
  async cycleDrafts(@CurrentUser() user:{sub:string;role:string}){
    if(!['treasurer','accountant','admin'].includes(user.role))throw new ForbiddenException('Cycle review access required');
    const groupFilter=user.role==='treasurer'?{group:{memberships:{some:{userId:user.sub,role:'treasurer',status:'active'}}}}:{};
    const rows=await prisma.susuCycleDraft.findMany({where:groupFilter,orderBy:[{groupId:'asc'},{revision:'desc'}],include:{group:{select:{name:true}},scheduleAuthorization:{select:{id:true,authorizedAt:true,authorizedBy:true}}},take:501});
    if(rows.length>500)throw new BadRequestException('Cycle review list exceeds supported size');
    return rows.map(({snapshotJson,...r})=>({...r,snapshot:JSON.parse(snapshotJson),authorization:'not_authorized'}));
  }

  @Post('cycle-drafts')
  async saveCycleDraft(@CurrentUser() user:{sub:string;role:string;name:string},@Body() dto:SaveCyclePlanDto){
    try{return await prisma.$transaction(async tx=>{
      const roster=await this.readPlanningRoster(tx,user,dto.groupId);
      if(!roster.canPlan)throw new BadRequestException('Group requires reconciliation before new cycle planning');
      const latest=await tx.susuCycleDraft.findFirst({where:{groupId:dto.groupId},orderBy:{revision:'desc'}});
      const reason=dto.correctionReason?.trim();
      if(latest?(latest.status!=='rejected'||latest.id!==dto.supersedesId||!reason||reason.length<5):!!dto.supersedesId||!!reason)throw new ConflictException('Only the latest rejected proposal can be replaced; include a correction reason');
      let snapshot:ReturnType<typeof planCycle>;
      try{snapshot=planCycle({members:roster.members.map(m=>m.id),order:dto.order,memberCount:roster.memberCount,totalRounds:roster.totalRounds,frequency:roster.frequency,amountP:roster.amountP,firstPeriod:dto.firstPeriod,periodsPerRound:dto.periodsPerRound,today:new Date().toISOString().slice(0,10)});}catch(e){throw new BadRequestException(e instanceof Error?e.message:'Invalid plan');}
      const draft=await tx.susuCycleDraft.create({data:{groupId:dto.groupId,revision:(latest?.revision??0)+1,supersedesId:latest?.id,correctionReason:reason,preparedBy:user.sub,snapshotJson:JSON.stringify(snapshot)}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'susu.cycle.draft',entityType:'susu_cycle_draft',entityId:draft.id,detail:JSON.stringify({groupId:roster.groupId,revision:draft.revision,authorization:'not_authorized'})}});
      return {id:draft.id,revision:draft.revision,status:draft.status,authorization:'not_authorized'};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Cycle records changed; reload before retrying');throw e;}
  }

  @Post('cycle-drafts/:id/review') @HttpCode(200)
  async reviewCycle(@CurrentUser() user:{sub:string;role:string;name:string},@Param('id') id:string,@Body() dto:ReviewCyclePlanDto){
    if(user.role!=='accountant')throw new ForbiddenException('Independent accountant review required');
    const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Review note required');
    try{return await prisma.$transaction(async tx=>{
      const r=await tx.susuCycleDraft.findUnique({where:{id}});if(!r)throw new NotFoundException('Cycle proposal not found');
      if(r.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');
      if(r.status!=='draft')throw new ConflictException('Cycle proposal already reviewed');
      if(dto.decision==='reviewed'){
        const snapshot=JSON.parse(r.snapshotJson) as ReturnType<typeof planCycle>;
        const g=await tx.susuGroup.findUnique({where:{id:r.groupId}});
        const members=await tx.susuMembership.findMany({where:{groupId:r.groupId,status:'active',user:{role:'customer'}},select:{userId:true}});
        const prior=await tx.contribution.count({where:{groupId:r.groupId}});
        if(!g||g.status!=='active'||g.currentRound!==1||prior!==0)throw new ConflictException('Group state changed');
        let fresh:ReturnType<typeof planCycle>;
        try{fresh=planCycle({members:members.map(m=>m.userId),order:snapshot.rounds.map(v=>v.beneficiaryId),memberCount:g.memberCount,totalRounds:g.totalRounds,frequency:g.contributionFrequency,amountP:g.contributionAmountP,firstPeriod:snapshot.firstPeriod,periodsPerRound:snapshot.periodsPerRound,today:new Date().toISOString().slice(0,10)});}catch{throw new ConflictException('Cycle proposal no longer matches group state');}
        if(JSON.stringify(fresh)!==JSON.stringify(snapshot))throw new ConflictException('Cycle terms changed; reject and replace the proposal');
      }
      const result=await tx.susuCycleDraft.updateMany({where:{id,status:'draft'},data:{status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),reviewNote:note}});
      if(result.count!==1)throw new ConflictException('Proposal changed during review');
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'susu.cycle.review',entityType:'susu_cycle_draft',entityId:id,detail:JSON.stringify({decision:dto.decision,authorization:'not_authorized'})}});
      return {id,status:dto.decision,authorization:'not_authorized'};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')throw new ConflictException('Cycle records changed; reload before retrying');throw e;}
  }

  @Post('cycle-drafts/:id/authorize-schedule') @HttpCode(200)
  async authorizeSchedule(@CurrentUser() user:{sub:string;role:string;name:string},@Param('id') id:string,@Body() dto:AuthorizeCycleScheduleDto){
    if(user.role!=='admin')throw new ForbiddenException('Administrator schedule authorization required');
    const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Authorization note required');
    try{return await prisma.$transaction(async tx=>{
      const r=await tx.susuCycleDraft.findUnique({where:{id}});
      if(!r)throw new NotFoundException('Cycle proposal not found');
      if(r.status!=='reviewed'||!r.reviewedBy||!r.reviewedAt)throw new ConflictException('Independent review required before authorization');
      if(r.preparedBy===user.sub||r.reviewedBy===user.sub||r.preparedBy===r.reviewedBy)throw new ForbiddenException('Distinct maker, reviewer and authorizer required');
      const g=await tx.susuGroup.findUnique({where:{id:r.groupId},include:{cycleAuthorization:true}});
      const latest=await tx.susuCycleDraft.findFirst({where:{groupId:r.groupId},orderBy:{revision:'desc'}});
      if(!g||g.cycleAuthorization||latest?.id!==id||g.status!=='active'||g.currentRound!==1||await tx.contribution.count({where:{groupId:r.groupId}}))throw new ConflictException('Group is not eligible for a new schedule');
      const members=await tx.susuMembership.findMany({where:{groupId:r.groupId,status:'active',user:{role:'customer'}},select:{userId:true}});
      const snapshot=JSON.parse(r.snapshotJson) as ReturnType<typeof planCycle>;
      let fresh:ReturnType<typeof planCycle>;
      try{fresh=planCycle({members:members.map(m=>m.userId),order:snapshot.rounds.map(v=>v.beneficiaryId),memberCount:g.memberCount,totalRounds:g.totalRounds,frequency:g.contributionFrequency,amountP:g.contributionAmountP,firstPeriod:snapshot.firstPeriod,periodsPerRound:snapshot.periodsPerRound,today:new Date().toISOString().slice(0,10)});}catch{throw new ConflictException('Reviewed plan no longer matches current group');}
      if(JSON.stringify(fresh)!==JSON.stringify(snapshot))throw new ConflictException('Reviewed plan terms changed');
      const row=await tx.susuCycleAuthorization.create({data:{groupId:r.groupId,draftId:id,authorizedBy:user.sub,note}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'susu.cycle.schedule_authorize',entityType:'susu_cycle_draft',entityId:id,detail:JSON.stringify({scheduleAuthorizationId:row.id,payoutAuthority:false})}});
      return {id:row.id,draftId:id,scheduleStatus:'authorized',payoutAuthority:false};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Schedule records changed; reload');throw e;}
  }

  private async authorizedPlan(tx:Prisma.TransactionClient,group:{id:string;memberCount:number;totalRounds:number;contributionFrequency:string;contributionAmountP:number}){
    const auth=await tx.susuCycleAuthorization.findUnique({where:{groupId:group.id},include:{draft:true}});
    if(!auth)return null;
    if(auth.draft.groupId!==group.id||auth.draft.status!=='reviewed')throw new ConflictException('Cycle authorization requires reconciliation');
    const members=await tx.susuMembership.findMany({where:{groupId:group.id,status:'active',user:{role:'customer'}},select:{userId:true}});
    try{return reconcileCycleSnapshot(JSON.parse(auth.draft.snapshotJson),{members:members.map(m=>m.userId),memberCount:group.memberCount,totalRounds:group.totalRounds,frequency:group.contributionFrequency,amountP:group.contributionAmountP});}catch{throw new ConflictException('Authorized cycle no longer matches group; manual reconciliation required');}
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
      const plan=await this.authorizedPlan(tx,g);
      if(plan){let round:ReturnType<typeof scheduledRound>;try{round=scheduledRound(plan,g.currentRound);}catch{throw new ConflictException('Authorized round requires reconciliation');}if(dto.beneficiaryId!==round.beneficiaryId||JSON.stringify(dto.periods)!==JSON.stringify(round.periods))throw new BadRequestException('Use the authorized beneficiary and period schedule');}
      const {assessment}=await this.inspectRound(tx,g,dto);
      const {receiptIds,...result}=assessment;
      return {...result,groupId:g.id,round:g.currentRound,verifiedReceiptCount:receiptIds.length,authorization:'not_authorized',scheduleStatus:plan?'authorized_schedule_only':'proposed_not_approved'};
    });
  }

  private async inspectRound(tx:Prisma.TransactionClient,g:{id:string;currentRound:number;memberCount:number;contributionFrequency:string;contributionAmountP:number},dto:PayoutReadinessDto){
      const members=await tx.susuMembership.findMany({where:{groupId:g.id,status:'active',user:{role:'customer'}},select:{userId:true}});
      const rows=await tx.contribution.findMany({where:{groupId:g.id,round:g.currentRound},orderBy:{id:'asc'}});
      const refs=rows.flatMap(r=>r.transactionRef?[r.transactionRef]:[]);
      const entries=rows.flatMap(r=>r.journalEntryNo?[r.journalEntryNo]:[]);
      const [txns,journals]=await Promise.all([tx.txn.findMany({where:{reference:{in:refs}}}),tx.journalEntry.findMany({where:{entryNo:{in:entries}},include:{lines:true}})]);
      const txByRef=new Map(txns.map(t=>[t.reference,t]));const journalByRef=new Map(journals.map(j=>[j.entryNo,j]));
      const evidence=rows.map(r=>{
        const t=txByRef.get(r.transactionRef||''),j=journalByRef.get(r.journalEntryNo||'');
        const verified=verifiedCollection(r,t,j,g.contributionFrequency);
        return {memberId:r.memberId,periodKey:r.periodKey,amountP:r.amountP,verified,receiptId:r.id};
      });
      const assessment=assessPayout({members:members.map(m=>m.userId),expectedMemberCount:g.memberCount,periods:dto.periods,frequency:g.contributionFrequency,beneficiary:dto.beneficiaryId,amountP:g.contributionAmountP,receipts:evidence,today:new Date().toISOString().slice(0,10)});
      return {assessment,receipts:rows.map(r=>({id:r.id,memberId:r.memberId,periodKey:r.periodKey,amountP:r.amountP,transactionRef:r.transactionRef,journalEntryNo:r.journalEntryNo}))};
  }

  private async payoutEvidence(tx:Prisma.TransactionClient,groupId:string){
    const g=await tx.susuGroup.findUnique({where:{id:groupId},include:{cycleAuthorization:true}});
    if(!g||!g.cycleAuthorization||g.status!=='active'||g.currentRound<1||g.currentRound>g.totalRounds)throw new BadRequestException('Authorized active round required');
    const plan=await this.authorizedPlan(tx,g);if(!plan)throw new BadRequestException('Authorized schedule required');
    const round=scheduledRound(plan,g.currentRound);
    const {assessment,receipts}=await this.inspectRound(tx,g,{groupId,beneficiaryId:round.beneficiaryId,periods:round.periods});
    return {groupId,groupName:g.name,scheduleId:g.cycleAuthorization.id,round:g.currentRound,beneficiaryId:round.beneficiaryId,periods:round.periods,amountP:assessment.expectedP,verifiedP:assessment.verifiedP,missing:assessment.missing,reasons:assessment.reasons,eligible:assessment.eligible,receipts};
  }

  @Get('groups/:id/current-payout')
  async currentPayout(@CurrentUser() user:{sub:string;role:string},@Param('id') id:string){
    if(user.role!=='treasurer')throw new ForbiddenException('Treasurer access required');
    return prisma.$transaction(async tx=>{const m=await tx.susuMembership.findUnique({where:{groupId_userId:{groupId:id,userId:user.sub}}});if(!m||m.status!=='active'||m.role!=='treasurer')throw new NotFoundException('Managed group not found');const e=await this.payoutEvidence(tx,id);const {receipts,...summary}=e;return {...summary,receiptCount:receipts.length,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }

  @Get('payout-drafts')
  async payoutDrafts(@CurrentUser() user:{sub:string;role:string}){
    if(!['treasurer','accountant','admin'].includes(user.role))throw new ForbiddenException('Payout review access required');
    const where=user.role==='treasurer'?{group:{memberships:{some:{userId:user.sub,role:'treasurer',status:'active'}}}}:{};
    const rows=await prisma.susuPayoutDraft.findMany({where,orderBy:[{createdAt:'desc'},{revision:'desc'}],include:{settlement:true},take:501});if(rows.length>500)throw new BadRequestException('Payout history exceeds supported size');
    return rows.map(({evidenceJson,...r})=>({...r,evidence:JSON.parse(evidenceJson),authorization:'not_authorized'}));
  }

  @Post('payout-drafts')
  async preparePayout(@CurrentUser() user:{sub:string;role:string;name:string},@Body() dto:PreparePayoutDto){
    if(user.role!=='treasurer')throw new ForbiddenException('Treasurer access required');const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Preparation note required');
    try{return await prisma.$transaction(async tx=>{const m=await tx.susuMembership.findUnique({where:{groupId_userId:{groupId:dto.groupId,userId:user.sub}}});if(!m||m.status!=='active'||m.role!=='treasurer')throw new NotFoundException('Managed group not found');const e=await this.payoutEvidence(tx,dto.groupId);if(!e.eligible)throw new BadRequestException('Round is not fully funded and reconciled');const latest=await tx.susuPayoutDraft.findFirst({where:{groupId:e.groupId,round:e.round},orderBy:{revision:'desc'}});if(latest?(latest.status!=='rejected'||latest.id!==dto.supersedesId):!!dto.supersedesId)throw new ConflictException('Only latest rejected proposal may be replaced');const evidenceJson=JSON.stringify(e),evidenceHash=createHash('sha256').update(evidenceJson).digest('hex');const r=await tx.susuPayoutDraft.create({data:{groupId:e.groupId,scheduleId:e.scheduleId,round:e.round,revision:(latest?.revision??0)+1,supersedesId:latest?.id,beneficiaryId:e.beneficiaryId,amountP:e.amountP,evidenceJson,evidenceHash,preparedBy:user.sub,preparationNote:note}});await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'susu.payout.prepare',entityType:'susu_payout_draft',entityId:r.id,detail:JSON.stringify({groupId:e.groupId,round:e.round,amountP:e.amountP,authorization:'none'})}});return {id:r.id,revision:r.revision,status:r.status,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Payout records changed; reload');throw e;}
  }

  @Post('payout-drafts/:id/review') @HttpCode(200)
  async reviewPayout(@CurrentUser() user:{sub:string;role:string;name:string},@Param('id') id:string,@Body() dto:ReviewCyclePlanDto){
    if(user.role!=='accountant')throw new ForbiddenException('Independent accountant review required');const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Review note required');
    try{return await prisma.$transaction(async tx=>{const r=await tx.susuPayoutDraft.findUnique({where:{id}});if(!r)throw new NotFoundException('Payout proposal not found');if(r.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');if(r.status!=='draft')throw new ConflictException('Payout already reviewed');if(dto.decision==='reviewed'){const e=await this.payoutEvidence(tx,r.groupId);if(!e.eligible||r.evidenceHash!==createHash('sha256').update(r.evidenceJson).digest('hex')||r.evidenceHash!==createHash('sha256').update(JSON.stringify(e)).digest('hex')||r.amountP!==e.amountP||r.beneficiaryId!==e.beneficiaryId||r.round!==e.round||r.scheduleId!==e.scheduleId)throw new ConflictException('Payout evidence changed; reject and reconcile');}const changed=await tx.susuPayoutDraft.updateMany({where:{id,status:'draft'},data:{status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),reviewNote:note}});if(changed.count!==1)throw new ConflictException('Payout changed during review');await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'susu.payout.review',entityType:'susu_payout_draft',entityId:id,detail:JSON.stringify({decision:dto.decision,authorization:'none'})}});return {id,status:dto.decision,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')throw new ConflictException('Payout changed; reload');throw e;}
  }

  @Post('payout-drafts/:id/settle-wallet') @HttpCode(200)
  async settleWallet(@CurrentUser() user:{sub:string;role:string;name:string},@Param('id') id:string,@Body() dto:AuthorizeCycleScheduleDto){
    if(user.role!=='admin')throw new ForbiddenException('Distinct administrator settlement authorization required');
    // The commercial release remains gated; only disposable synthetic GitHub CI can exercise this path.
    const url=process.env.DATABASE_URL??'';let isolated=url==='file:/tmp/isusu-ci.db';
    if(/^postgres(?:ql)?:/i.test(url)){const parsed=new URL(url);isolated=parsed.hostname==='127.0.0.1'&&parsed.port==='5432'&&['/isusu_ci','/isusu_ci_transfer'].includes(parsed.pathname)&&parsed.username==='isusu_ci'&&parsed.searchParams.get('schema')==='public';}
    if(process.env.NODE_ENV==='production'||process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true'||process.env.ISUSU_ALLOW_DEMO_SEED!=='1'||!isolated)throw new ForbiddenException('Internal settlement is restricted to isolated synthetic verification');
    const note=dto.note.trim();if(note.length<5)throw new BadRequestException('Authorization note required');
    try{return await prisma.$transaction(async tx=>{
      const r=await tx.susuPayoutDraft.findUnique({where:{id},include:{settlement:true}});if(!r)throw new NotFoundException('Payout proposal not found');
      if(r.groupId!=='grp-payout-qa'||r.status!=='reviewed'||!r.reviewedBy||r.preparedBy===user.sub||r.reviewedBy===user.sub||r.preparedBy===r.reviewedBy)throw new ForbiddenException('Reviewed synthetic proposal and three distinct actors required');
      if(r.settlement)return {...r.settlement,replayed:true,channel:'synthetic_internal_wallet'};
      const e=await this.payoutEvidence(tx,r.groupId);
      if(!e.eligible||r.evidenceHash!==createHash('sha256').update(r.evidenceJson).digest('hex')||r.evidenceHash!==createHash('sha256').update(JSON.stringify(e)).digest('hex')||r.amountP!==e.amountP||r.beneficiaryId!==e.beneficiaryId||r.round!==e.round||r.scheduleId!==e.scheduleId)throw new ConflictException('Payout evidence changed; reconcile before release');
      const g=await tx.susuGroup.findUniqueOrThrow({where:{id:r.groupId}});const plan=await this.authorizedPlan(tx,g);if(!plan)throw new ConflictException('Authorized schedule missing');
      const wallets=await tx.wallet.findMany({where:{userId:r.beneficiaryId,type:'main',status:'active'},take:2});if(wallets.length!==1||wallets[0].balanceP>2147483647-r.amountP)throw new BadRequestException('Beneficiary wallet requires reconciliation');
      const reference='SUSU-PAYOUT-'+r.id;
      const transaction=await this.store.credit(r.beneficiaryId,toGhs(r.amountP),{type:'susu_payout',description:'Synthetic internal susu payout',reference,category:'Susu'},'susu_payout',tx);
      const journal=await this.journal.post(user.name,'Synthetic internal susu payout','susu_payout',[{account:'2010 Member Savings Deposits (Susu)',debit:toGhs(r.amountP)},{account:'2030 Member Wallet Liability',credit:toGhs(r.amountP)}],user.sub,tx);
      const receipt=await tx.susuPayoutReceipt.create({data:{draftId:id,groupId:r.groupId,round:r.round,beneficiaryId:r.beneficiaryId,amountP:r.amountP,transactionRef:transaction.reference,journalEntryNo:journal.entryNo,authorizedBy:user.sub,authorizationNote:note}});
      const next=plan.rounds.find(v=>v.round===r.round+1);const changed=await tx.susuGroup.updateMany({where:{id:r.groupId,status:'active',currentRound:r.round},data:next?{currentRound:next.round,nextPayoutDate:next.periods[next.periods.length-1]}:{status:'completed',nextPayoutDate:null}});if(changed.count!==1)throw new ConflictException('Round changed during settlement');
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'susu.payout.settle_wallet',entityType:'susu_payout_receipt',entityId:receipt.id,detail:JSON.stringify({draftId:id,round:r.round,reference,amountP:r.amountP,nextRound:next?.round??null,synthetic:true})}});
      return {...receipt,replayed:false,channel:'synthetic_internal_wallet'};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Settlement state changed; reload before retrying');throw e;}
  }

  @Post('contribute')
  @HttpCode(HttpStatus.CREATED)
  async contribute(@CurrentUser() user:{sub:string;name:string;role:string},@Body() dto:ContributeDto) {
    if(user.role!=='customer') throw new ForbiddenException('Self contribution requires a customer account');
    try{return await prisma.$transaction(async tx=>{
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
      const plan=await this.authorizedPlan(tx,group);
      if(plan){try{scheduledRound(plan,group.currentRound,user.sub,periodKey);}catch{throw new BadRequestException('Collection is outside the authorized round or period');}}
      else {
        // The pre-existing collection path exists solely for the legacy synthetic regression.
        const legacyFixture=process.env.CI==='true'&&process.env.ISUSU_ALLOW_DEMO_SEED==='1'&&['grp-001','grp-002'].includes(group.id);
        if(!legacyFixture)throw new BadRequestException('Authorized collection schedule required');
      }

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
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Contribution changed; reload and retry identical request');throw e;}
  }
}
