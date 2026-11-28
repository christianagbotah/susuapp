import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { prisma, toP, toGhs, Tx } from './persistence';
import { JournalEntryDto, JournalLineDto } from '../data/types';

/**
 * Double-entry journal. Every money movement posts a balanced
 * entry — debits must equal credits or the post is rejected.
 * The accountant reads these as the books of record.
 */
@Injectable()
export class JournalService {
  private async nextEntryNo(tx: Tx): Promise<string> {
    const count = await tx.journalEntry.count();
    return `JV-${1001 + count}`;
  }

  async post(
    postedBy: string,
    memo: string,
    source: string,
    lines: JournalLineDto[],
    postedByUserId?: string,
    tx: Tx = prisma,
  ): Promise<JournalEntryDto> {
    const totalDebit = lines.reduce((s, l) => s + toP(l.debit ?? 0), 0);
    const totalCredit = lines.reduce((s, l) => s + toP(l.credit ?? 0), 0);
    if (totalDebit === 0 || totalCredit === 0) {
      throw new BadRequestException('Journal entry needs both a debit and a credit side');
    }
    if (totalDebit !== totalCredit) {
      throw new BadRequestException(
        `Unbalanced journal entry: debits ₵${toGhs(totalDebit).toFixed(2)} != credits ₵${toGhs(totalCredit).toFixed(2)}`,
      );
    }
    const entryNo = await this.nextEntryNo(tx);
    const entry = await tx.journalEntry.create({
      data: {
        entryNo, memo, source, postedBy,
        postedByUserId: postedByUserId ?? null,
        lines: {
          create: lines.map((l) => ({
            account: l.account, debitP: toP(l.debit ?? 0), creditP: toP(l.credit ?? 0), memo: l.memo,
          })),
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
  async findByEntryNo(entryNo: string): Promise<JournalEntryDto> {
    const row = await prisma.journalEntry.findFirst({
      where: { entryNo }, include: { lines: true },
    });
    if (!row) {
      throw new NotFoundException(`Journal entry ${entryNo} not found`);
    }
    return this.mapEntry(row);
  }

  /** The reversal entry for a reference, when one exists — the books are
   * append-only, so an entry may only be reversed once. */
  async findReversal(entryNo: string): Promise<JournalEntryDto | null> {
    const row = await prisma.journalEntry.findFirst({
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
