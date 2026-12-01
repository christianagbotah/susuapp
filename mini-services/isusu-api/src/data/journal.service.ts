import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { prisma, toGhs, Tx } from './persistence';
import {postingPermitted} from '../modules/journal/period-close';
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
  ): Promise<JournalEntryDto> {
    if (lines.length < 2 || lines.length > 100) throw new BadRequestException('Journal needs 2–100 lines');
    if (!memo.trim() || memo.length > 500) throw new BadRequestException('Invalid journal memo');
    const minor = (value: number): number => {
      const rounded = Math.round(value * 100);
      if (!Number.isFinite(value) || value < 0 || rounded > 2147483647 || Math.abs(value * 100 - rounded) > 0.000001) throw new BadRequestException('Journal amount must be non-negative and precise to two decimals');
      return rounded;
    };
    const normalized = lines.map(l => {
      const debitP = minor(l.debit ?? 0), creditP = minor(l.credit ?? 0);
      if (!l.account.trim() || l.account.length > 200 || (debitP > 0) === (creditP > 0)) throw new BadRequestException('Each line requires an account and exactly one positive side');
      return { account: l.account.trim(), debitP, creditP, memo: l.memo };
    });
    const totalDebit = normalized.reduce((s, l) => s + l.debitP, 0);
    const totalCredit = normalized.reduce((s, l) => s + l.creditP, 0);
    if (totalDebit === 0 || totalCredit === 0) {
      throw new BadRequestException('Journal entry needs both a debit and a credit side');
    }
    if (totalDebit !== totalCredit) {
      throw new BadRequestException(
        `Unbalanced journal entry: debits ₵${toGhs(totalDebit).toFixed(2)} != credits ₵${toGhs(totalCredit).toFixed(2)}`,
      );
    }
    // UUID references avoid count-based collisions across simultaneous posts.
    // Reversals share a deterministic unique entry number; the DB enforces once-only posting.
    const entryNo = source.startsWith('reversal:') ? `JV-R-${source.slice(9)}` : `JV-${randomUUID()}`;
    const date=new Date();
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
    const rows = await prisma.journalEntry.findMany({
      orderBy: { date: 'desc' }, take: Math.min(limit, 200), include: { lines: true },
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
