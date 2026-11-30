import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {LoanProduct} from '@prisma/client';
import { prisma, toP, toGhs } from '../../data/persistence';
import { DataStoreService } from '../../data/data-store.service';
import { JournalService } from '../../data/journal.service';
import { AuditService } from '../../data/audit.service';
import {portfolioMonitor} from './portfolio-monitor';
import { loanSchedule } from './loan-schedule';
import { quoteLoan, dueDate, LoanQuote, TermUnit, allocatePayment } from './loan-quote';
import { PipelineApplication, PipelineAppraisal, JwtPayload, JournalLineDto } from '../../data/types';

const STAGE_ORDER = ['new', 'documents_pending', 'field_visit', 'appraisal', 'recommended'] as const;

const MEMBER_WALLET = '2030 Member Wallet Liability';
const LOAN_PORTFOLIO = '1040 Loan Portfolio';
const FEE_INCOME = '4020 Loan Interest & Fee Income';

@Injectable()
export class LoansService {
  constructor(
    private readonly store: DataStoreService,
    private readonly journal: JournalService,
    private readonly audit: AuditService,
  ) {}

  async listFor(user: Pick<JwtPayload, 'sub' | 'role'>) {
    if (user.role === 'admin' || user.role === 'accountant' || user.role === 'compliance_officer') {
      return this.store.listLoans();
    }
    return this.store.listLoansFor(user.sub);
  }

  async portfolioMonitoring(){
    return prisma.$transaction(async tx=>{const rows=await tx.loan.findMany({where:{status:{in:['active','defaulted']}},select:{id:true,status:true,quoteJson:true,disbursedAt:true,amountP:true,remainingBalanceP:true,totalPaidP:true,repayments:{select:{amountP:true,principalP:true,interestP:true,createdAt:true}}},take:501});if(rows.length>500)throw new BadRequestException('Portfolio exceeds supported report size');return portfolioMonitor(rows,new Date());},{isolationLevel:'Serializable'});
  }

  async scheduleFor(loanId:string,user:Pick<JwtPayload,'sub'|'role'>) {
    return prisma.$transaction(async tx=>{
      const loan=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{orderBy:[{createdAt:'asc'},{id:'asc'}]}}});
      if(!loan||(!['admin','accountant','compliance_officer'].includes(user.role)&&loan.applicantId!==user.sub)) throw new NotFoundException('Loan not found');
      if(!loan.quoteJson||!loan.disbursedAt) return {loanId,status:'unavailable',reason:loan.disbursedAt?'LEGACY_QUOTE_NOT_RECONCILED':'NOT_DISBURSED'};
      try {
        const quote=JSON.parse(loan.quoteJson) as LoanQuote;
        const schedule=loanSchedule(quote,loan.disbursedAt,loan.totalPaidP,new Date());
        const receipts=loan.repayments;
        if(schedule.remainingP!==loan.remainingBalanceP||receipts.reduce((s,r)=>s+r.amountP,0)!==loan.totalPaidP||receipts.some(r=>r.principalP+r.interestP!==r.amountP)||receipts.reduce((s,r)=>s+r.principalP,0)!==quote.principalP-schedule.principalOutstandingP||receipts.reduce((s,r)=>s+r.interestP,0)!==quote.interestP-schedule.interestOutstandingP) throw new Error('Receipt reconciliation required');
        return {loanId,status:'available',currency:'GHS',...schedule,receipts:receipts.map(r=>({id:r.id,reference:r.reference,amountP:r.amountP,principalP:r.principalP,interestP:r.interestP,date:r.createdAt,journalEntryNo:r.journalEntryNo}))};
      } catch {return {loanId,status:'unavailable',reason:'RECONCILIATION_REQUIRED'};}
    });
  }

  private calculateProductQuote(product:LoanProduct,amount:number,term:number):LoanQuote {
    if (!product.isActive) throw new NotFoundException('Loan product not found or inactive');
    if (!Number.isFinite(amount)||amount<50||amount<toGhs(product.minAmountP)||amount>toGhs(product.maxAmountP)) throw new BadRequestException('Amount outside the product range');
    if (!Number.isInteger(term)||term<1||term>36||term<product.minTerm||term>product.maxTerm) throw new BadRequestException('Term outside the product range');
    try{return quoteLoan(toP(amount),product.interestRate,product.processingFeePercent,term,product.termUnit as TermUnit);}catch{throw new BadRequestException('Invalid loan product or quote');}
  }

  async previewQuote(dto:{productId:string;amount:number;term:number}) {
    const product=await prisma.loanProduct.findUnique({where:{id:dto.productId}});
    if(!product)throw new NotFoundException('Loan product not found or inactive');
    return {productId:product.id,productName:product.name,interestRate:product.interestRate,feeRate:product.processingFeePercent,status:'indicative_not_approved',quote:this.calculateProductQuote(product,dto.amount,dto.term)};
  }

  /** Customer applies. All products open an application; funds require a separate approved action. */
  async apply(user: JwtPayload, dto: { productId?: string; type: string; amount: number; termMonths: number; purpose: string; disbursementMethod?: 'momo' | 'mtn' | 'telecel' | 'at' | 'bank'; disbursementPhone?: string; guarantorName?: string; guarantorPhone?: string }) {
    if (user.role !== 'customer') {
      throw new ForbiddenException('Only authenticated customers can apply for their own loans');
    }
    const product = dto.productId
      ? await prisma.loanProduct.findUnique({ where: { id: dto.productId } })
      : await prisma.loanProduct.findFirst({ where: { name: { contains: dto.type }, isActive: true } });
    if (!product || !product.isActive) throw new NotFoundException('Loan product not found or inactive');
    const amountGhs = dto.amount;
    const quote = this.calculateProductQuote(product,amountGhs,dto.termMonths);

    const applicant = await this.store.findUserById(user.sub);
    const creditScore = 55 + Math.min(Math.round(applicant?.kycLevel === 'full' ? 20 : 8), 25);
    const method = dto.disbursementMethod ?? 'momo';
    // Applications are not disbursements. Even instant products require approved policy and funding authority.
    return prisma.$transaction(async tx => {
      const loan = await this.store.createLoan({
        applicantId:user.sub, applicantName:user.name, applicantPhone:user.phone, type:dto.type as 'business',
        amount:amountGhs, interestRate:product.interestRate, term:quote.term, termUnit:quote.unit,
        status:'pending', monthlyPayment:toGhs(quote.installments[0].amountP), remainingBalance:toGhs(quote.totalDueP), totalPaid:0,
        nextPaymentDate:'', startDate:'', endDate:'', purpose:dto.purpose, creditScore,
        branch:applicant?.branch || 'Accra Central', disbursementMethod:method,
      }, tx);
      await tx.loan.update({where:{id:loan.id},data:{quoteJson:JSON.stringify(quote)}});
      const row=await tx.loanApplication.create({data:{loanId:loan.id,applicantId:user.sub,applicantName:user.name,phone:user.phone,productName:product.name,amountP:quote.principalP,tenorMonths:quote.term,purpose:dto.purpose,stage:'new',branch:loan.branch,dailyRate:quote.unit==='days'?toGhs(quote.installments[0].amountP):null}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'loan.apply',entityType:'loan',entityId:loan.id,detail:JSON.stringify({productId:product.id,applicationId:row.id,quote})}});
      return {loan, application:this.mapApplication(row), quote};
    });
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
      const application = await prisma.loanApplication.findUnique({where:{loanId},include:{approval:true,appraisals:{orderBy:{createdAt:'desc'},take:1}}});
      if (!application || application.stage !== 'approved' || application.approval?.status !== 'approved' || application.appraisals[0]?.recommendation !== 'approve') throw new BadRequestException('Approved appraisal and branch decision required');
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
  async disburse(loanId: string, user: JwtPayload, dto: { method: 'wallet' | 'momo' | 'bank'; number?: string }) {
    // External settlement must come through a verified provider workflow, not an internal credit.
    if (dto.method !== 'wallet') throw new BadRequestException('External payout requires verified settlement; unavailable in this release');
    return prisma.$transaction(async tx => {
      const loan=await tx.loan.findUnique({where:{id:loanId}});
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status!=='approved' || loan.disbursedAt) throw new BadRequestException('Loan is not eligible for disbursement');
      if (!loan.quoteJson) throw new BadRequestException('Legacy loan needs an approved quote');
      const quote=JSON.parse(loan.quoteJson) as LoanQuote;
      const app=await tx.loanApplication.findUnique({where:{loanId},include:{approval:true}});
      if (!app || app.stage!=='approved' || app.approval?.status!=='approved') throw new BadRequestException('Independent branch approval required');
      const start=new Date();
      const claimed=await tx.loan.updateMany({where:{id:loanId,status:'approved',disbursedAt:null},data:{status:'active',disbursedAt:start,disbursementMethod:'wallet',startDate:dueDate(start,0,quote.unit),endDate:dueDate(start,quote.term,quote.unit),nextPaymentDate:dueDate(start,1,quote.unit),remainingBalanceP:quote.totalDueP}});
      if (claimed.count!==1) throw new BadRequestException('Loan already processed');
      const credit=await this.store.credit(loan.applicantId,toGhs(quote.netP),{type:'loan_disbursement',description:'Loan credited to internal wallet',reference:'LOAN-'+loan.id,category:'Loan',counterpartName:'Internal wallet'},'loan_disbursement',tx);
      const lines: JournalLineDto[]=[{account:LOAN_PORTFOLIO,debit:toGhs(quote.principalP)},{account:MEMBER_WALLET,credit:toGhs(quote.netP)}];
      if(quote.feeP) lines.push({account:FEE_INCOME,credit:toGhs(quote.feeP)});
      const entry=await this.journal.post(user.name,'Internal wallet loan disbursement','loan_disbursement',lines,user.sub,tx);
      await tx.loanApplication.update({where:{id:app.id},data:{stage:'disbursed'}});
      await tx.loanApprovalRequest.update({where:{applicationId:app.id},data:{status:'disbursed'}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'loan.disburse',entityType:'loan',entityId:loan.id,detail:JSON.stringify({reference:credit.reference,quote,journal:entry.entryNo,method:'wallet'})}});
      const updated=await this.store.updateLoan(loanId,{},tx);
      return {loan:updated,walletBalance:credit.balanceAfter,journalEntryNos:[entry.entryNo],reference:credit.reference};
    });
  }

  async repayWallet(loanId: string, user: JwtPayload, dto: {amount:number;requestId:string}) {
    const amountP=toP(dto.amount);
    return prisma.$transaction(async tx=>{
      const loan=await tx.loan.findUnique({where:{id:loanId}});
      if(!loan || loan.applicantId!==user.sub) throw new NotFoundException('Loan not found');
      const prior=await tx.loanRepayment.findUnique({where:{loanId_requestId:{loanId,requestId:dto.requestId}}});
      if(prior) {
        if(prior.amountP!==amountP) throw new BadRequestException('Request ID already used with different amount');
        return {receipt:prior,replayed:true};
      }
      if(loan.status!=='active'||!loan.quoteJson||!loan.disbursedAt) throw new BadRequestException('Loan is not eligible for repayment');
      const quote=JSON.parse(loan.quoteJson) as LoanQuote;
      if(quote.totalDueP-loan.totalPaidP!==loan.remainingBalanceP) throw new BadRequestException('Loan requires reconciliation');
      let allocation: ReturnType<typeof allocatePayment>;
      try { allocation=allocatePayment(quote,loan.totalPaidP,amountP); }
      catch { throw new BadRequestException('Repayment exceeds outstanding balance or is invalid'); }
      const changed=await tx.loan.updateMany({where:{id:loanId,status:'active',totalPaidP:loan.totalPaidP,remainingBalanceP:loan.remainingBalanceP},data:{totalPaidP:{increment:amountP},remainingBalanceP:allocation.remainingP,status:allocation.remainingP===0?'repaid':'active',nextPaymentDate:allocation.remainingP===0?null:dueDate(loan.disbursedAt,allocation.completed+1,quote.unit)}});
      if(changed.count!==1) throw new BadRequestException('Loan changed; refresh before retrying');
      const reference='REPAY-'+loanId+'-'+dto.requestId;
      const debit=await this.store.debit(user.sub,dto.amount,{type:'loan_repayment',description:'Loan repayment from wallet',reference,category:'Loan'},tx);
      const lines:JournalLineDto[]=[{account:MEMBER_WALLET,debit:dto.amount}];
      if(allocation.principalP) lines.push({account:LOAN_PORTFOLIO,credit:toGhs(allocation.principalP)});
      if(allocation.interestP) lines.push({account:FEE_INCOME,credit:toGhs(allocation.interestP)});
      const entry=await this.journal.post(user.name,'Wallet loan repayment','loan_repayment',lines,user.sub,tx);
      const receipt=await tx.loanRepayment.create({data:{loanId,requestId:dto.requestId,amountP,principalP:allocation.principalP,interestP:allocation.interestP,remainingP:allocation.remainingP,balanceAfterP:toP(debit.balanceAfter),reference,journalEntryNo:entry.entryNo}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'loan.repay',entityType:'loan',entityId:loanId,detail:JSON.stringify({receiptId:receipt.id,reference,amountP,allocation,journal:entry.entryNo})}});
      return {receipt,replayed:false};
    });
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
