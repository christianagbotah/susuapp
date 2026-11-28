import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JournalService } from '../../data/journal.service';
import { AuditService } from '../../data/audit.service';
import { PostJournalDto } from './dto/journal.dto';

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
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Roles('accountant', 'admin', 'compliance_officer')
  @ApiOperation({ summary: 'Double-entry ledger — balanced entries with lines (accountant/admin/compliance)' })
  @ApiQuery({ name: 'limit', required: false })
  list(@Query('limit') limit?: string) {
    return this.journal.list(limit ? parseInt(limit, 10) : 50);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles('accountant', 'admin')
  @ApiOperation({
    summary: 'Post a manual journal entry (accountant/admin) — balance is enforced server-side and the post is audit-recorded',
  })
  async post(@CurrentUser() user: JwtActor, @Body() dto: PostJournalDto) {
    const source = dto.source?.trim() || 'manual';
    const entry = await this.journal.post(user.name, dto.memo.trim(), source, dto.lines, user.sub);
    const debit = entry.lines.reduce((s, l) => s + l.debit, 0);
    await this.audit.log(
      { id: user.sub, name: user.name, role: user.role },
      'journal.post', 'journal_entry', entry.entryNo,
      { memo: entry.memo, amount: debit, lines: entry.lines.length, source },
    );
    return entry;
  }

  @Post(':entryNo/reverse')
  @HttpCode(HttpStatus.CREATED)
  @Roles('accountant', 'admin')
  @ApiOperation({
    summary: 'Reverse a journal entry (accountant/admin) — posts the mirrored entry; the books stay append-only',
  })
  async reverse(@CurrentUser() user: JwtActor, @Param('entryNo') entryNo: string) {
    const original = await this.journal.findByEntryNo(entryNo).catch(() => {
      throw new NotFoundException(`Journal entry ${entryNo} not found`);
    });
    if (original.source?.startsWith('reversal:')) {
      throw new BadRequestException(`Journal entry ${entryNo} is itself a reversal — reversals are not reversible`);
    }
    const existingReversal = await this.journal.findReversal(entryNo);
    if (existingReversal) {
      throw new BadRequestException(`Journal entry ${entryNo} was already reversed (${existingReversal.entryNo})`);
    }
    const mirrorLines = original.lines.map((l) => ({
      account: l.account, debit: l.credit, credit: l.debit, memo: l.memo,
    }));
    const reversal = await this.journal.post(
      user.name, `Reversal: ${original.memo}`, `reversal:${original.entryNo}`, mirrorLines, user.sub,
    );
    await this.audit.log(
      { id: user.sub, name: user.name, role: user.role },
      'journal.reverse', 'journal_entry', original.entryNo,
      { reversalEntryNo: reversal.entryNo, amount: original.lines.reduce((s, l) => s + l.debit, 0) },
    );
    return reversal;
  }
}
