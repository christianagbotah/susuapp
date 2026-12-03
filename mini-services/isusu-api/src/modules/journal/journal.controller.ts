import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JournalService } from '../../data/journal.service';
import { prisma } from '../../data/persistence';
import { Prisma } from '@prisma/client';
import { reportPeriod, scanJournalTrialBalance } from './trial-balance';
import { accountMappingCoverage } from './account-mapping';
import { classBreakdown } from './class-breakdown';
import { accountLedger, type LedgerEvidence } from './account-ledger';
import { MAX_REPORT_ENTRIES, REPORT_BATCH_SIZE } from './trial-balance';
import {walletLiabilityComparison} from './wallet-liability';
import { PostJournalDto } from './dto/journal.dto';
import {syntheticDirectJournalAllowed} from './manual-posting-policy';

interface JwtActor {
  sub: string;
  name: string;
  role: string;
}

@ApiTags('Journal')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('journal')
export class JournalController {
  constructor(
    private readonly journal: JournalService,
  ) {}

  @Get()
  @Roles('accountant', 'admin', 'compliance_officer')
  @ApiOperation({ summary: 'Double-entry ledger — balanced entries with lines (accountant/admin/compliance)' })
  @ApiQuery({ name: 'limit', required: false })
  list(@Query('limit') limit?: string) {
    return this.journal.list(limit ? parseInt(limit, 10) : 50);
  }

  @Get('trial-balance')
  @Header('Cache-Control','no-store')
  @Roles('accountant','admin','compliance_officer')
  async trialBalance(@Query('from') from:string,@Query('to') to:string) {
    let period:ReturnType<typeof reportPeriod>;
    try { period=reportPeriod(from,to); } catch { throw new BadRequestException('Choose a valid date range (maximum 367 days)'); }
    try {
      return await prisma.$transaction(async tx=>{
        const where={date:{lt:period.end}};
        const count=await tx.journalEntry.count({where});
        const report=await scanJournalTrialBalance(count,(after,take)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,lines:{take:101,select:{account:true,debitP:true,creditP:true}}}}),period.start,period.end);
        return {...report,mapping:accountMappingCoverage(report.accounts),classBreakdown:classBreakdown(report.accounts)};
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:6000});
    } catch { throw new BadRequestException('Complete journal evidence could not be verified for this report'); }
  }

  @Get('wallet-liability')
  @Header('Cache-Control','no-store')
  @Roles('accountant','admin','compliance_officer')
  async walletLiability(){
    try{return await prisma.$transaction(async tx=>{
      const wallets=await tx.wallet.findMany({take:10001,orderBy:{id:'asc'},select:{id:true,userId:true,type:true,currency:true,status:true,balanceP:true,user:{select:{role:true}}}});
      if(wallets.length>10000)throw Error('Wallet evidence limit');
      const asOf=new Date(),end=new Date(+asOf+1),where={date:{lt:end}};
      if(await tx.journalEntry.count({where:{date:{gte:end}}}))throw Error('Future journal evidence requires investigation');
      const count=await tx.journalEntry.count({where});
      const report=await scanJournalTrialBalance(count,(after,take)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,lines:{take:101,select:{account:true,debitP:true,creditP:true}}}}),new Date('1970-01-01T00:00:00Z'),end);
      return {...walletLiabilityComparison(wallets,report.accounts),asOf:asOf.toISOString(),journalEntryCount:report.entryCount};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new BadRequestException('Complete current wallet and journal evidence unavailable');}
  }

  @Get('account-ledger')
  @Header('Cache-Control','no-store')
  @Roles('accountant','admin','compliance_officer')
  async ledger(@Query('account') account:string,@Query('from') from:string,@Query('to') to:string) {
    try {
      if(typeof account!=='string'||!account.trim()||account.length>200)throw Error('Invalid account');
      const period=reportPeriod(from,to);
      return await prisma.$transaction(async tx=>{
        const where={date:{lt:period.end},lines:{some:{account}}};
        const count=await tx.journalEntry.count({where});
        // Smaller complete-history bound for detail reports; never return partial evidence.
        if(count>Math.min(5000,MAX_REPORT_ENTRIES))throw Error('Ledger history limit');
        const entries:LedgerEvidence[]=[];let after:string|undefined;
        const read=(take:number)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,entryNo:true,date:true,source:true,memo:true,lines:{take:101,select:{account:true,debitP:true,creditP:true}}}});
        while(entries.length<count){const size=Math.min(REPORT_BATCH_SIZE,count-entries.length);const page=await read(size);if(page.length!==size)throw Error('Incomplete ledger snapshot');entries.push(...page);after=page[page.length-1].id;}
        if((await read(1)).length)throw Error('Ledger snapshot changed');
        return accountLedger(account,entries,period.start,period.end);
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:6000});
    } catch {throw new BadRequestException('Complete account ledger unavailable; select an exact stored label and supported period');}
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles('accountant', 'admin')
  @ApiOperation({
    summary: 'Legacy direct manual journal regression (disposable CI only)',
  })
  async post(@CurrentUser() user: JwtActor, @Body() dto: PostJournalDto) {
    if(!syntheticDirectJournalAllowed(process.env))throw new ForbiddenException('Direct manual journals and reversals are restricted to disposable regression fixtures; independently authorized source-linked corrections are required');
    if (dto.source && dto.source.trim() !== 'manual') throw new BadRequestException('Manual journal source must be manual');
    return prisma.$transaction(async tx => {
      const entry = await this.journal.post(user.name, dto.memo.trim(), 'manual', dto.lines, user.sub, tx);
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'journal.post',entityType:'journal_entry',entityId:entry.entryNo,detail:JSON.stringify({memo:entry.memo,lines:entry.lines.length,source:'manual'})}});
      return entry;
    });
  }

  @Post(':entryNo/reverse')
  @HttpCode(HttpStatus.CREATED)
  @Roles('accountant', 'admin')
  @ApiOperation({
    summary: 'Legacy manual reversal regression (disposable CI only)',
  })
  async reverse(@CurrentUser() user: JwtActor, @Param('entryNo') entryNo: string) {
    if(!syntheticDirectJournalAllowed(process.env))throw new ForbiddenException('Direct manual journals and reversals are restricted to disposable regression fixtures; independently authorized source-linked corrections are required');
    try {
      return await prisma.$transaction(async tx => {
        const original = await this.journal.findByEntryNo(entryNo, tx);
        if (original.source !== 'manual') throw new BadRequestException('Only manual journals can be reversed here; operational transactions require a domain reversal');
        if (await this.journal.findReversal(entryNo, tx)) throw new BadRequestException('Journal already reversed');
        const mirrorLines = original.lines.map(l => ({account:l.account,debit:l.credit,credit:l.debit,memo:l.memo}));
        const reversal = await this.journal.post(user.name, `Reversal: ${original.memo}`, `reversal:${original.entryNo}`, mirrorLines, user.sub, tx);
        await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'journal.reverse',entityType:'journal_entry',entityId:original.entryNo,detail:JSON.stringify({reversalEntryNo:reversal.entryNo})}});
        return reversal;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new BadRequestException('Journal already reversed');
      throw error;
    }
  }
}
