import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { prisma, toGhs, Tx } from './persistence';
import {postingPermitted} from '../modules/journal/period-close';
import {normalizeJournalPosting} from '../modules/journal/journal-posting';
import {syntheticPayrollAccrualAllowed} from '../modules/payroll/accrual-posting';
import { JournalEntryDto, JournalLineDto } from '../data/types';

/**
 * Double-entry journal. Every money movement posts a balanced
 * entry — debits must equal credits or the post is rejected.
 * The accountant reads these as the books of record.
 */
@Injectable()
export class JournalService {
  async post(
    postedBy: string,
    memo: string,
    source: string,
    lines: JournalLineDto[],
    postedByUserId: string | undefined,
    tx: Tx,
    accrualDate?: Date,
  ): Promise<JournalEntryDto> {
    let normalized:ReturnType<typeof normalizeJournalPosting>["lines"];
    try { normalized=normalizeJournalPosting(postedBy,memo,source,lines).lines; }
    catch { throw new BadRequestException('Invalid or unbalanced journal posting'); }
    // UUID references avoid count-based collisions across simultaneous posts.
    // Reversals share a deterministic unique entry number; the DB enforces once-only posting.
    const entryNo = source.startsWith('reversal:') ? `JV-R-${source.slice(9)}` : `JV-${randomUUID()}`;
    const now=new Date();
    if(accrualDate!==undefined&&(!syntheticPayrollAccrualAllowed(process.env)||!source.startsWith('payroll_accrual:')||
       !(accrualDate instanceof Date)||!Number.isFinite(+accrualDate)||accrualDate>now))
      throw new BadRequestException('Historical posting is not authorized');
    const date=accrualDate??now;
    const closure=await tx.accountingPeriodClose.findFirst({where:{status:'closed'},orderBy:{cutoff:'desc'},select:{cutoff:true}});
    if(!postingPermitted(date,closure?.cutoff??null))throw new BadRequestException('Accounting period is closed');
    const entry = await tx.journalEntry.create({
      data: {
        entryNo, memo, source, postedBy, date,
        postedByUserId: postedByUserId ?? null,
        lines: {
          create: normalized,
        },
      },
      include: { lines: true },
    });
    return this.mapEntry(entry);
  }

  async list(limit = 50): Promise<JournalEntryDto[]> {
    if(!Number.isSafeInteger(limit)||limit<1)throw new BadRequestException('Invalid journal limit');
    const rows = await prisma.journalEntry.findMany({
      orderBy: [{ date: 'desc' },{id:'desc'}], take: Math.min(limit, 200), include: { lines: true },
    });
    return rows.map((e) => this.mapEntry(e));
  }

  /** Look up one entry by its human reference (JV-####) — 404-shaped NotFound. */
  async findByEntryNo(entryNo: string, tx: Tx = prisma): Promise<JournalEntryDto> {
    const row = await tx.journalEntry.findFirst({
      where: { entryNo }, include: { lines: true },
    });
    if (!row) {
      throw new NotFoundException(`Journal entry ${entryNo} not found`);
    }
    return this.mapEntry(row);
  }

  /** The reversal entry for a reference, when one exists — the books are
   * append-only, so an entry may only be reversed once. */
  async findReversal(entryNo: string, tx: Tx = prisma): Promise<JournalEntryDto | null> {
    const row = await tx.journalEntry.findFirst({
      where: { source: `reversal:${entryNo}` }, include: { lines: true },
    });
    return row ? this.mapEntry(row) : null;
  }

  private mapEntry(e: { id: string; entryNo: string; date: Date; memo: string; postedBy: string; source: string | null; lines: { account: string; debitP: number; creditP: number; memo: string | null }[] }): JournalEntryDto {
    return {
      id: e.id, entryNo: e.entryNo, date: e.date.toISOString(), memo: e.memo, postedBy: e.postedBy,
      source: e.source ?? undefined,
      lines: e.lines.map((l) => ({ account: l.account, debit: toGhs(l.debitP), credit: toGhs(l.creditP), memo: l.memo ?? undefined })),
    };
  }
}
