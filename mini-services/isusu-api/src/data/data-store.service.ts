import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma, toP, toGhs, Tx } from './persistence';
import { ApiUser, Wallet, Txn, SusuGroup, Contribution, Loan, ApiNotification } from './types';
import {checkedMainWalletMovement} from './wallet-movement';

type PrismaUser = {
  id: string; name: string; email: string; phone: string; role: string;
  kycLevel: string; memberSince: string; location?: string | null; branch?: string | null; passwordHash?: string | null;
};

// ============================================================
// DataStoreService — now Prisma-backed (SQLite dev / Postgres prod).
// Repository pattern: module services keep their call shape, only
// async now. All money crosses the boundary through toP/toGhs so
// the API surface keeps GHS numbers while the DB holds pesewas.
// ============================================================
@Injectable()
export class DataStoreService {
  private counter = 1000;

  nextId(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${Date.now().toString(36)}-${this.counter}`;
  }

  generateReference(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let ref = '';
    for (let i = 0; i < 6; i++) ref += chars[Math.floor(Math.random() * chars.length)];
    return `ISP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${ref}`;
  }

  // ---------- users ----------
  private mapUser(u: PrismaUser): ApiUser {
    return {
      id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role as ApiUser['role'],
      kycLevel: u.kycLevel as ApiUser['kycLevel'], memberSince: u.memberSince,
      location: u.location ?? undefined, branch: u.branch ?? undefined, passwordHash: u.passwordHash ?? undefined,
    };
  }

  async findUserByPhone(phone: string): Promise<ApiUser | null> {
    const u = await prisma.user.findUnique({ where: { phone } });
    return u ? this.mapUser(u) : null;
  }

  async findUserById(id: string): Promise<ApiUser | null> {
    const u = await prisma.user.findUnique({ where: { id } });
    return u ? this.mapUser(u) : null;
  }

  async listUsers(): Promise<ApiUser[]> {
    const rows = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((u) => this.mapUser(u));
  }

  sanitizeUser(user: ApiUser): Omit<ApiUser, 'passwordHash'> {
    const { passwordHash: _ph, ...safe } = user;
    return safe;
  }

  async counts(): Promise<{ users: number; transactions: number; loans: number }> {
    const [users, transactions, loans] = await Promise.all([
      prisma.user.count(), prisma.txn.count(), prisma.loan.count(),
    ]);
    return { users, transactions, loans };
  }

  // ---------- wallets ----------
  private mapWallet(w: { id: string; userId: string; type: string; balanceP: number; currency: string; status: string; isDefault: boolean }): Wallet {
    return { id: w.id, userId: w.userId, type: w.type as Wallet['type'], balance: toGhs(w.balanceP), currency: w.currency as Wallet['currency'], status:w.status, isDefault:w.isDefault };
  }

  async getWallets(userId: string): Promise<Wallet[]> {
    const rows = await prisma.wallet.findMany({ where: { userId }, orderBy: { isDefault: 'desc' } });
    return rows.map((w) => this.mapWallet(w));
  }

  async mainWallet(userId: string): Promise<Wallet> {
    const w = await prisma.wallet.findFirst({ where: { userId, type: 'main' } });
    if (!w) throw new NotFoundException('Main wallet not found');
    return this.mapWallet(w);
  }

  // ---------- money movement ----------
  private async writeTxn(
    userId:string,amountP:number,balanceAfterP:number,
    txn:Omit<Txn,'id'|'userId'|'balanceAfter'|'currency'|'status'|'date'|'amount'>,
    type:Txn['type'],tx:Tx,
  ):Promise<Txn>{
    const row=await tx.txn.create({data:{userId,type,amountP,currency:'GHS',status:'completed',date:new Date(),description:txn.description,reference:txn.reference,category:txn.category,balanceAfterP,counterpartName:txn.counterpartName}});
    return {id:row.id,userId,type,amount:toGhs(row.amountP),currency:'GHS',status:'completed',date:row.date.toISOString(),description:row.description,reference:row.reference,category:row.category,balanceAfter:toGhs(row.balanceAfterP),counterpartName:row.counterpartName??undefined};
  }

  // Operational wallet changes must participate in the caller's journal/receipt transaction.
  // A standalone helper transaction would allow an unlinked balance mutation.
  private async moveMainWallet(userId:string,amount:number,txn:Omit<Txn,'id'|'userId'|'balanceAfter'|'currency'|'status'|'date'|'amount'>,type:Txn['type'],direction:'debit'|'credit',tx:Tx):Promise<Txn>{
    if(!tx||tx===prisma)throw new BadRequestException('Operational journal transaction required');
    const prefixes:Partial<Record<Txn['type'],string>>={loan_repayment:'REPAY-',susu_contribution:'SUSU-',loan_disbursement:'LOAN-',susu_payout:'SUSU-PAYOUT-'};
    const allowed=direction==='debit'?['loan_repayment','susu_contribution']:['loan_disbursement','susu_payout'];
    if(!allowed.includes(type)||type!==txn.type||!prefixes[type]||!txn.reference.startsWith(prefixes[type]!))throw new BadRequestException('Source-linked wallet movement required');
    const wallets=await tx.wallet.findMany({where:{userId,type:'main'},take:2,include:{user:{select:{role:true}}}});
    let movement:ReturnType<typeof checkedMainWalletMovement>;try{movement=checkedMainWalletMovement(wallets,userId,amount,direction);}catch{throw new BadRequestException('Main wallet, amount or available balance requires reconciliation');}
    const w=movement.wallet;
    const changed=await tx.wallet.updateMany({where:{id:w.id,userId,type:'main',status:'active',currency:'GHS',balanceP:w.balanceP},data:{balanceP:movement.balanceAfterP}});
    if(changed.count!==1)throw new BadRequestException('Wallet changed; reload and reconcile before retrying');
    return this.writeTxn(userId,movement.amountP,movement.balanceAfterP,txn,type,tx);
  }

  async debit(userId:string,amount:number,txn:Omit<Txn,'id'|'userId'|'balanceAfter'|'currency'|'status'|'date'|'amount'>,tx:Tx):Promise<Txn>{return this.moveMainWallet(userId,amount,txn,txn.type,'debit',tx);}
  async credit(userId:string,amount:number,txn:Omit<Txn,'id'|'userId'|'balanceAfter'|'currency'|'status'|'date'|'amount'>,type:Txn['type'],tx:Tx):Promise<Txn>{return this.moveMainWallet(userId,amount,txn,type,'credit',tx);}

  // ---------- transactions ----------
  async listTransactions(userId: string, type?: string, limit?: number): Promise<Txn[]> {
    const rows = await prisma.txn.findMany({
      where: { userId, ...(type ? { type } : {}) },
      orderBy: { date: 'desc' },
      take: Math.min(Math.max(limit ?? 50, 1), 100),
    });
    return rows.map((row) => ({
      id: row.id, userId: row.userId, type: row.type as Txn['type'], amount: toGhs(row.amountP),
      currency: row.currency as Txn['currency'], status: row.status as Txn['status'],
      date: row.date.toISOString(), description: row.description, reference: row.reference,
      category: row.category, balanceAfter: toGhs(row.balanceAfterP), counterpartName: row.counterpartName ?? undefined,
    }));
  }

  // ---------- susu ----------
  private mapGroup(g: { id: string; name: string; description: string; contributionFrequency: string; contributionAmountP: number; memberCount: number; currentRound: number; totalRounds: number; nextPayoutDate: string | null; myRole: string; status: string }): SusuGroup {
    return {
      id: g.id, name: g.name, description: g.description,
      contributionFrequency: g.contributionFrequency as SusuGroup['contributionFrequency'],
      contributionAmount: toGhs(g.contributionAmountP), memberCount: g.memberCount,
      currentRound: g.currentRound, totalRounds: g.totalRounds,
      nextPayoutDate: g.nextPayoutDate ?? '', myRole: g.myRole as SusuGroup['myRole'], status: g.status as SusuGroup['status'],
    };
  }

  async listGroups(): Promise<SusuGroup[]> {
    const rows = await prisma.susuGroup.findMany({ orderBy: { id: 'asc' } });
    return rows.map((g) => this.mapGroup(g));
  }

  async findGroup(id: string): Promise<SusuGroup | null> {
    const g = await prisma.susuGroup.findUnique({ where: { id } });
    return g ? this.mapGroup(g) : null;
  }

  async listContributionsFor(memberId: string): Promise<Contribution[]> {
    const rows = await prisma.contribution.findMany({ where: { memberId }, orderBy: { date: 'desc' } });
    return rows.map((c) => ({
      id: c.id, groupId: c.groupId, groupName: c.groupName, memberId: c.memberId, memberName: c.memberName,
      amount: toGhs(c.amountP), date: c.date.toISOString(), status: c.status as Contribution['status'],
      collectedByName: c.collectedByName, round: c.round,
    }));
  }

  async addContribution(input: Omit<Contribution, 'amount'> & { amount: number }, tx: Tx = prisma): Promise<Contribution> {
    const row = await tx.contribution.create({
      data: {
        groupId: input.groupId, groupName: input.groupName, memberId: input.memberId, memberName: input.memberName,
        amountP: toP(input.amount), date: new Date(input.date), status: input.status,
        collectedByName: input.collectedByName, round: input.round,
      },
    });
    return { ...input, id: row.id, date: row.date.toISOString() };
  }

  // ---------- loans ----------
  private mapLoan(l: {
    id: string; applicantId: string; applicantName: string; applicantPhone: string; type: string;
    amountP: number; interestRate: number; term: number; termUnit: string; status: string;
    monthlyPaymentP: number; remainingBalanceP: number; totalPaidP: number;
    nextPaymentDate: string | null; startDate: string | null; endDate: string | null;
    purpose: string; creditScore: number; branch: string | null; disbursementMethod: string; rejectionReason?: string | null;
  }): Loan {
    return {
      id: l.id, applicantId: l.applicantId, applicantName: l.applicantName, applicantPhone: l.applicantPhone,
      type: l.type as Loan['type'], amount: toGhs(l.amountP), interestRate: l.interestRate,
      term: l.term, termUnit: l.termUnit as Loan['termUnit'], status: l.status as Loan['status'],
      monthlyPayment: toGhs(l.monthlyPaymentP), remainingBalance: toGhs(l.remainingBalanceP),
      totalPaid: toGhs(l.totalPaidP), nextPaymentDate: l.nextPaymentDate ?? '', startDate: l.startDate ?? '',
      endDate: l.endDate ?? '', purpose: l.purpose, creditScore: l.creditScore, branch: l.branch ?? 'Accra Central',
      disbursementMethod: l.disbursementMethod as Loan['disbursementMethod'],
      rejectionReason: l.rejectionReason ?? undefined,
    };
  }

  async listLoans(): Promise<Loan[]> {
    const rows = await prisma.loan.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map((l) => this.mapLoan(l));
  }

  async listLoansFor(applicantId: string): Promise<Loan[]> {
    const rows = await prisma.loan.findMany({ where: { applicantId }, orderBy: { createdAt: 'desc' } });
    return rows.map((l) => this.mapLoan(l));
  }

  async findLoan(id: string): Promise<Loan | null> {
    const l = await prisma.loan.findUnique({ where: { id } });
    return l ? this.mapLoan(l) : null;
  }

  async createLoan(input: Omit<Loan, 'id'>, tx: Tx = prisma): Promise<Loan> {
    const row = await tx.loan.create({
      data: {
        applicantId: input.applicantId, applicantName: input.applicantName, applicantPhone: input.applicantPhone,
        type: input.type, amountP: toP(input.amount), interestRate: input.interestRate,
        term: input.term, termUnit: input.termUnit, status: input.status,
        monthlyPaymentP: toP(input.monthlyPayment), remainingBalanceP: toP(input.remainingBalance),
        totalPaidP: toP(input.totalPaid), nextPaymentDate: input.nextPaymentDate || null,
        startDate: input.startDate || null, endDate: input.endDate || null, purpose: input.purpose,
        creditScore: input.creditScore, branch: input.branch, disbursementMethod: input.disbursementMethod,
      },
    });
    return this.mapLoan(row);
  }

  async updateLoan(id: string, patch: Partial<Omit<Loan, 'id' | 'applicantId' | 'applicantName' | 'applicantPhone'>>, tx: Tx = prisma): Promise<Loan> {
    const data: Record<string, unknown> = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.interestRate !== undefined) data.interestRate = patch.interestRate;
    if (patch.monthlyPayment !== undefined) data.monthlyPaymentP = toP(patch.monthlyPayment);
    if (patch.remainingBalance !== undefined) data.remainingBalanceP = toP(patch.remainingBalance);
    if (patch.totalPaid !== undefined) data.totalPaidP = toP(patch.totalPaid);
    if (patch.nextPaymentDate !== undefined) data.nextPaymentDate = patch.nextPaymentDate || null;
    if (patch.startDate !== undefined) data.startDate = patch.startDate || null;
    if (patch.endDate !== undefined) data.endDate = patch.endDate || null;
    if (patch.rejectionReason !== undefined) data.rejectionReason = patch.rejectionReason;
    if (patch.reviewedBy !== undefined) data.reviewedBy = patch.reviewedBy;
    if (patch.reviewDate !== undefined) data.reviewDate = patch.reviewDate;
    if (patch.disbursedAt !== undefined) data.disbursedAt = patch.disbursedAt ? new Date(patch.disbursedAt) : null;
    const row = await tx.loan.update({ where: { id }, data });
    return this.mapLoan(row);
  }

  // ---------- notifications ----------
  async listNotifications(userId: string): Promise<ApiNotification[]> {
    const rows = await prisma.apiNotification.findMany({ where: { userId }, orderBy: { date: 'desc' } });
    return rows.map((n) => ({
      id: n.id, userId: n.userId, title: n.title, message: n.message,
      type: n.type as ApiNotification['type'], date: n.date.toISOString(), read: n.read, category: n.category,
    }));
  }

  async markRead(userId: string, id: string): Promise<boolean> {
    const n = await prisma.apiNotification.findFirst({ where: { id, userId } });
    if (!n) return false;
    await prisma.apiNotification.update({ where: { id }, data: { read: true } });
    return true;
  }

  async markAllRead(userId: string): Promise<void> {
    await prisma.apiNotification.updateMany({ where: { userId }, data: { read: true } });
  }
}
