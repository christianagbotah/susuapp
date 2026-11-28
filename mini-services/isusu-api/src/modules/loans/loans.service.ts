import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { prisma, toP, toGhs } from '../../data/persistence';
import { DataStoreService } from '../../data/data-store.service';
import { JournalService } from '../../data/journal.service';
import { AuditService } from '../../data/audit.service';
import { PipelineApplication, PipelineAppraisal, JwtPayload } from '../../data/types';

const STAGE_ORDER = ['new', 'documents_pending', 'field_visit', 'appraisal', 'recommended'] as const;

const MOMO_FLOAT = '1020 MTN MoMo Float';
const GCB_BANK = '1030 GCB Bank';
const LOAN_PORTFOLIO = '1040 Loan Portfolio';
const FEE_INCOME = '4020 Loan Interest & Fee Income';

@Injectable()
export class LoansService {
  constructor(
    private readonly store: DataStoreService,
    private readonly journal: JournalService,
    private readonly audit: AuditService,
  ) {}

  private cashAccount(method: string): string {
    return method === 'bank' ? GCB_BANK : MOMO_FLOAT;
  }

  async listFor(user: Pick<JwtPayload, 'sub' | 'role'>) {
    if (user.role === 'admin' || user.role === 'accountant' || user.role === 'compliance_officer') {
      return this.store.listLoans();
    }
    return this.store.listLoansFor(user.sub);
  }

  /** Customer applies. Reviewed products open a pipeline entry; instant products disburse on the spot. */
  async apply(user: JwtPayload, dto: { productId?: string; type: string; amount: number; termMonths: number; purpose: string; disbursementMethod?: 'momo' | 'mtn' | 'telecel' | 'at' | 'bank'; disbursementPhone?: string; guarantorName?: string; guarantorPhone?: string }) {
    if (user.role !== 'customer' && user.role !== 'agent') {
      throw new ForbiddenException('Only customers (or agents on behalf of customers) can apply for loans');
    }
    const product = dto.productId
      ? await prisma.loanProduct.findUnique({ where: { id: dto.productId } })
      : await prisma.loanProduct.findFirst({ where: { name: { contains: dto.type }, isActive: true } });
    if (!product || !product.isActive) throw new NotFoundException('Loan product not found or inactive');
    const amountGhs = dto.amount;
    if (amountGhs < toGhs(product.minAmountP) || amountGhs > toGhs(product.maxAmountP)) {
      throw new BadRequestException(
        `${product.name} accepts ₵${toGhs(product.minAmountP).toFixed(0)}–₵${toGhs(product.maxAmountP).toFixed(0)}; requested ₵${amountGhs.toFixed(2)}`,
      );
    }
    if (dto.termMonths < product.minTerm || dto.termMonths > product.maxTerm) {
      throw new BadRequestException(`${product.name} term is ${product.minTerm}–${product.maxTerm} ${product.termUnit}`);
    }

    const applicant = await this.store.findUserById(user.sub);
    const creditScore = 55 + Math.min(Math.round(applicant?.kycLevel === 'full' ? 20 : 8), 25);
    const fee = Math.round(amountGhs * product.processingFeePercent) / 100;
    const method: 'momo' | 'mtn' | 'telecel' | 'at' | 'bank' = dto.disbursementMethod ?? 'momo';
    const perPeriod = Math.round((amountGhs * (1 + product.interestRate / 100)) / dto.termMonths * 100) / 100;

    const loan = await this.store.createLoan({
      applicantId: user.sub,
      applicantName: user.name,
      applicantPhone: user.phone,
      type: product.autoApprove ? 'personal' : (dto.type as 'business'),
      amount: amountGhs,
      interestRate: product.interestRate,
      term: dto.termMonths,
      termUnit: product.termUnit as 'months' | 'weeks' | 'days',
      status: product.autoApprove ? 'approved' : 'pending',
      monthlyPayment: perPeriod,
      remainingBalance: amountGhs,
      totalPaid: 0,
      nextPaymentDate: '',
      startDate: '',
      endDate: '',
      purpose: dto.purpose,
      creditScore,
      branch: applicant?.branch || 'Accra Central',
      disbursementMethod: method,
    });

    let application: PipelineApplication | undefined;
    let walletBalance: number | undefined;
    const journalEntryNos: string[] = [];

    if (product.autoApprove) {
      // Instant product: money moves now — ONE atomic transaction covers
      // the wallet credit, the txn record, the loan stamp and both journal
      // entries. Audit writes follow after the commit.
      const net = Math.round((amountGhs - fee) * 100) / 100;
      const cash = this.cashAccount(method);
      const txn = await prisma.$transaction(async (tx) => {
        const credit = await this.store.credit(user.sub, amountGhs, {
          type: 'loan_disbursement',
          description: `Instant loan disbursed — ${product.name}`,
          reference: this.store.generateReference(),
          category: 'Loan',
          counterpartName: method === 'bank' ? 'Bank transfer' : 'MTN MoMo',
        }, 'loan_disbursement', tx);
        await tx.loan.update({ where: { id: loan.id }, data: { disbursedAt: new Date() } });
        const entry = await this.journal.post(
          'system', `Loan disbursed — ${user.name} (${product.name})`, 'loan_disbursement',
          [{ account: LOAN_PORTFOLIO, debit: net, memo: `${product.name} principal (net of fee)` },
           { account: cash, credit: net, memo: 'Disbursement via ' + (method === 'bank' ? 'GCB Bank' : 'MTN MoMo') }],
          undefined, tx,
        );
        journalEntryNos.push(entry.entryNo);
        if (fee > 0) {
          const feeEntry = await this.journal.post(
            'system', `Processing fee — ${user.name} (${product.name})`, 'loan_disbursement',
            [{ account: cash, debit: fee, memo: 'Fee collected at source' },
             { account: FEE_INCOME, credit: fee, memo: 'Processing fee income' }],
            undefined, tx,
          );
          journalEntryNos.push(feeEntry.entryNo);
        }
        return credit;
      });
      walletBalance = txn.balanceAfter;
      await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.apply', 'loan', loan.id, { product: product.name, amount: amountGhs, instant: true });
      await this.audit.log({ id: 'system', name: 'system', role: 'system' }, 'loan.disburse', 'loan', loan.id, { amount: amountGhs, fee, method, reference: txn.reference });
    } else {
      // Reviewed product: open the officer pipeline entry
      const row = await prisma.loanApplication.create({
        data: {
          loanId: loan.id, applicantId: user.sub, applicantName: user.name, phone: user.phone,
          productName: product.name, amountP: toP(amountGhs), tenorMonths: dto.termMonths,
          purpose: dto.purpose, stage: 'new', branch: applicant?.branch || 'Accra Central',
          dailyRate: product.repaymentFrequency === 'daily' ? Math.round(amountGhs * (1 + product.interestRate / 100) / dto.termMonths * 100) / 100 : null,
        },
      });
      application = this.mapApplication(row);
      await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.apply', 'loan', loan.id, { product: product.name, amount: amountGhs, applicationId: row.id });
    }

    return { loan, application, walletBalance, journalEntryNos: journalEntryNos.length ? journalEntryNos : undefined };
  }

  /** Officer pipeline — applications under review with appraisals and BM decisions. */
  async pipeline(): Promise<PipelineApplication[]> {
    const rows = await prisma.loanApplication.findMany({
      orderBy: { submittedDate: 'desc' },
      include: { appraisals: { orderBy: { createdAt: 'desc' }, take: 1 }, approval: true },
    });
    return rows.map((row) => {
      const mapped = this.mapApplication(row);
      const appraisal = row.appraisals[0];
      if (appraisal) {
        mapped.appraisal = this.mapAppraisal(appraisal);
      }
      if (row.approval) {
        mapped.bmDecision = {
          status: row.approval.status,
          appraisalScore: row.approval.appraisalScore,
          creditGrade: row.approval.creditGrade,
          officerRecommendation: row.approval.officerRecommendation,
          decisionDate: row.approval.requestDate.toISOString(),
        };
      }
      return mapped;
    });
  }

  /** Officer advances the application one stage along the pipeline. */
  async advance(loanId: string, user: JwtPayload, toStage: string): Promise<PipelineApplication> {
    const row = await prisma.loanApplication.findUnique({ where: { loanId } });
    if (!row) throw new NotFoundException('No pipeline application for this loan');
    const idx = STAGE_ORDER.indexOf(row.stage as typeof STAGE_ORDER[number]);
    if (idx === -1 || idx === STAGE_ORDER.length - 1) {
      throw new BadRequestException(`Application is terminal (stage: ${row.stage})`);
    }
    const expectedNext = STAGE_ORDER[idx + 1];
    if (toStage !== expectedNext) {
      throw new BadRequestException(`Stage order violation: expected ${expectedNext}, got ${toStage}`);
    }
    const updated = await prisma.loanApplication.update({
      where: { id: row.id },
      data: { stage: toStage, officerName: user.name },
    });

    if (toStage === 'recommended') {
      await this.createBmRequest(updated.loanId, updated, user.name);
    }
    await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.advance', 'loan_application', row.id, { from: row.stage, to: toStage });
    return this.mapApplication(updated);
  }

  /** Officer records the 5C appraisal (AI-assisted provenance included). */
  async appraise(loanId: string, user: JwtPayload, dto: {
    character: number; capacity: number; capital: number; collateral: number; conditions: number;
    fieldVisitDate?: string; businessLocation?: string; notes?: string;
    recommendation: 'approve' | 'reject' | 'reduce_amount'; recommendedAmount?: number;
    aiRationale?: string; aiFlags?: string;
  }): Promise<PipelineApplication> {
    const row = await prisma.loanApplication.findUnique({ where: { loanId } });
    if (!row) throw new NotFoundException('No pipeline application for this loan');
    await prisma.loanAppraisal.create({
      data: {
        applicationId: row.id,
        character: dto.character, capacity: dto.capacity, capital: dto.capital,
        collateral: dto.collateral, conditions: dto.conditions,
        fieldVisitDate: dto.fieldVisitDate, businessLocation: dto.businessLocation, notes: dto.notes,
        recommendation: dto.recommendation,
        recommendedAmountP: dto.recommendedAmount ? toP(dto.recommendedAmount) : null,
        officerName: user.name,
        aiRationale: dto.aiRationale, aiFlags: dto.aiFlags, aiAssistedAt: dto.aiRationale ? new Date().toISOString() : null,
      },
    });
    await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.appraise', 'loan_application', row.id, {
      scores: [dto.character, dto.capacity, dto.capital, dto.collateral, dto.conditions],
      recommendation: dto.recommendation, aiAssisted: !!dto.aiRationale,
    });
    const fresh = await prisma.loanApplication.findUnique({
      where: { id: row.id },
      include: { appraisals: { orderBy: { createdAt: 'desc' }, take: 1 }, approval: true },
    });
    const mapped = this.mapApplication(fresh!);
    if (fresh!.appraisals[0]) mapped.appraisal = this.mapAppraisal(fresh!.appraisals[0]);
    return mapped;
  }

  /** Branch manager decision on a high-value approval request. */
  async bmDecision(loanId: string, user: JwtPayload, dto: { decision: 'approve' | 'reject'; reason?: string }): Promise<PipelineApplication> {
    const row = await prisma.loanApplication.findUnique({ where: { loanId }, include: { approval: true } });
    if (!row) throw new NotFoundException('No pipeline application for this loan');
    if (!row.approval) throw new BadRequestException('No branch-manager approval request exists for this application');
    if (row.approval.status !== 'pending_bm') throw new BadRequestException(`Approval request already ${row.approval.status}`);

    await prisma.loanApprovalRequest.update({
      where: { id: row.approval.id },
      data: { status: dto.decision === 'approve' ? 'approved' : 'rejected' },
    });
    const updated = await prisma.loanApplication.update({
      where: { id: row.id },
      data: { stage: dto.decision === 'approve' ? 'approved' : 'rejected' },
    });
    await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.bm_decision', 'loan_application', row.id, {
      decision: dto.decision, reason: dto.reason, amount: toGhs(row.approval.amountP), grade: row.approval.creditGrade,
    });
    return this.mapApplication(updated);
  }

  /** Admin approves a pending loan. */
  async review(loanId: string, user: JwtPayload, dto: { action: 'approve' | 'reject'; reason?: string }) {
    const loan = await this.store.findLoan(loanId);
    if (!loan) throw new NotFoundException('Loan not found');
    if (loan.status !== 'pending') throw new BadRequestException(`Loan is already ${loan.status}`);

    if (dto.action === 'approve') {
      const updated = await this.store.updateLoan(loanId, { status: 'approved', reviewedBy: user.name, reviewDate: new Date().toISOString() });
      await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.approve', 'loan', loanId, { amount: loan.amount, product: loan.type });
      return updated;
    }
    const updated = await this.store.updateLoan(loanId, { status: 'rejected', rejectionReason: dto.reason || 'Did not meet lending criteria', reviewedBy: user.name, reviewDate: new Date().toISOString() });
    const appRow = await prisma.loanApplication.findUnique({ where: { loanId } });
    if (appRow && appRow.stage !== 'disbursed') {
      await prisma.loanApplication.update({ where: { id: appRow.id }, data: { stage: 'rejected' } });
    }
    await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.reject', 'loan', loanId, { reason: dto.reason, amount: loan.amount });
    return updated;
  }

  /** Admin disburses an approved loan — the only path that moves money for reviewed products. */
  async disburse(loanId: string, user: JwtPayload, dto: { method: 'momo' | 'bank'; number: string }) {
    const loan = await this.store.findLoan(loanId);
    if (!loan) throw new NotFoundException('Loan not found');
    if (loan.status === 'active') throw new BadRequestException('Loan already disbursed — double payout blocked');
    if (loan.status !== 'approved') throw new BadRequestException(`Loan must be approved before disbursement (status: ${loan.status})`);

    const product = await prisma.loanProduct.findFirst({ where: { name: { contains: loan.type }, isActive: true } })
      ?? await prisma.loanProduct.findFirst({ where: { autoApprove: false, isActive: true } });
    const feePercent = product?.processingFeePercent ?? 0;
    const fee = Math.round(loan.amount * feePercent) / 100;
    const net = Math.round((loan.amount - fee) * 100) / 100;

    const start = new Date();
    const end = new Date(); end.setMonth(end.getMonth() + loan.term);
    const next = new Date(); next.setMonth(next.getMonth() + 1);
    const cash = this.cashAccount(dto.method);
    const journalEntryNos: string[] = [];

    // ONE atomic transaction: wallet credit, txn record, loan activation,
    // pipeline stage and journal entries commit together or not at all.
    const txn = await prisma.$transaction(async (tx) => {
      const credit = await this.store.credit(loan.applicantId, loan.amount, {
        type: 'loan_disbursement',
        description: `Loan disbursed — ${loan.type} loan`,
        reference: this.store.generateReference(),
        category: 'Loan',
        counterpartName: dto.method === 'bank' ? `GCB Bank ${dto.number}` : `MTN MoMo ${dto.number}`,
      }, 'loan_disbursement', tx);
      const updated = await this.store.updateLoan(loanId, {
        status: 'active',
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        nextPaymentDate: next.toISOString().slice(0, 10),
        disbursedAt: new Date().toISOString(),
        remainingBalance: loan.amount,
      }, tx);
      const entry = await this.journal.post(
        user.name, `Loan disbursement — ${loan.applicantName} (${loan.type})`, 'loan_disbursement',
        [{ account: LOAN_PORTFOLIO, debit: net, memo: `${loan.type} loan principal (net of fee)` },
         { account: cash, credit: net, memo: `Disbursement via ${dto.method === 'bank' ? 'GCB Bank' : 'MTN MoMo'} ${dto.number}` }],
        user.sub, tx,
      );
      journalEntryNos.push(entry.entryNo);
      if (fee > 0) {
        const feeEntry = await this.journal.post(
          user.name, `Processing fee — ${loan.applicantName} (${loan.type})`, 'loan_disbursement',
          [{ account: cash, debit: fee, memo: 'Fee collected at source' },
           { account: FEE_INCOME, credit: fee, memo: 'Processing fee income' }],
          user.sub, tx,
        );
        journalEntryNos.push(feeEntry.entryNo);
      }
      const appRow = await tx.loanApplication.findUnique({ where: { loanId } });
      if (appRow) {
        await tx.loanApplication.update({ where: { id: appRow.id }, data: { stage: 'disbursed' } });
        await tx.loanApprovalRequest.updateMany({ where: { applicationId: appRow.id }, data: { status: 'disbursed' } });
      }
      return { credit, updated };
    });

    const updated = txn.updated;

    await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'loan.disburse', 'loan', loanId, {
      applicant: loan.applicantName, amount: loan.amount, fee, method: dto.method,
      walletBalanceAfter: txn.credit.balanceAfter, journal: journalEntryNos,
    });

    return { loan: updated, walletBalance: txn.credit.balanceAfter, journalEntryNos, reference: txn.credit.reference };
  }

  // ---------- helpers ----------
  private async createBmRequest(loanId: string, app: { id: string; applicantId: string; applicantName: string; productName: string; amountP: number; tenorMonths: number; purpose: string }, officerName: string) {
    const latest = await prisma.loanAppraisal.findFirst({ where: { applicationId: app.id }, orderBy: { createdAt: 'desc' } });
    const scores = latest ? [latest.character, latest.capacity, latest.capital, latest.collateral, latest.conditions] : [3, 3, 3, 3, 3];
    const appraisalScore = Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 20);
    const grade = appraisalScore >= 80 ? 'A' : appraisalScore >= 70 ? 'B' : appraisalScore >= 60 ? 'C' : appraisalScore >= 50 ? 'D' : 'E';
    const loan = await this.store.findLoan(loanId);
    const monthlyDeduction = loan?.monthlyPayment ?? toGhs(app.amountP) / Math.max(app.tenorMonths, 1);
    await prisma.loanApprovalRequest.upsert({
      where: { applicationId: app.id },
      update: { status: 'pending_bm' },
      create: {
        applicationId: app.id, loanId, applicantName: app.applicantName, applicantId: app.applicantId,
        productName: app.productName, amountP: app.amountP, tenorMonths: app.tenorMonths,
        interestRate: loan?.interestRate ?? 8,
        officerRecommendation: latest?.recommendation === 'reject' ? 'reject' : 'approve',
        officerName, appraisalScore, creditGrade: grade,
        purpose: app.purpose, monthlyDeductionP: toP(monthlyDeduction),
      },
    });
  }

  private mapApplication(row: { id: string; loanId: string; applicantId: string; applicantName: string; phone: string; productName: string; amountP: number; tenorMonths: number; purpose: string; stage: string; submittedDate: Date; branch: string | null; dailyRate: number | null; officerName: string | null }): PipelineApplication {
    return {
      id: row.id, loanId: row.loanId, applicantId: row.applicantId, applicantName: row.applicantName,
      phone: row.phone, productName: row.productName, amount: toGhs(row.amountP), tenorMonths: row.tenorMonths,
      purpose: row.purpose, stage: row.stage as PipelineApplication['stage'],
      submittedDate: row.submittedDate.toISOString(), branch: row.branch ?? undefined,
      dailyRate: row.dailyRate ?? undefined, officerName: row.officerName ?? undefined,
    };
  }

  private mapAppraisal(a: { character: number; capacity: number; capital: number; collateral: number; conditions: number; fieldVisitDate: string | null; businessLocation: string | null; notes: string | null; recommendation: string; recommendedAmountP: number | null; officerName: string; aiRationale: string | null; aiFlags: string | null; aiAssistedAt: string | null }): PipelineAppraisal {
    return {
      character: a.character, capacity: a.capacity, capital: a.capital, collateral: a.collateral, conditions: a.conditions,
      fieldVisitDate: a.fieldVisitDate ?? undefined, businessLocation: a.businessLocation ?? undefined,
      notes: a.notes ?? undefined, recommendation: a.recommendation as PipelineAppraisal['recommendation'],
      recommendedAmount: a.recommendedAmountP ? toGhs(a.recommendedAmountP) : undefined,
      officerName: a.officerName, aiRationale: a.aiRationale ?? undefined,
      aiFlags: a.aiFlags ? (JSON.parse(a.aiFlags) as string[]) : undefined,
      aiAssistedAt: a.aiAssistedAt ?? undefined,
    };
  }
}
