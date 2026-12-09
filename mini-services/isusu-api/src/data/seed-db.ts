// ============================================================
// Seed the iSusuPro database (idempotent — wipes and reseeds).
// Run: npx ts-node --transpile-only src/data/seed-db.ts
// All demo accounts use PIN 123456 (bcrypt-hashed, never stored plain).
// ============================================================
import * as bcrypt from 'bcryptjs';
import {planCycle} from '../modules/susu/cycle-plan';
import { prisma, toP } from './persistence';

const DEMO_PIN = '123456';
const hash = () => bcrypt.hashSync(DEMO_PIN, 8);

function daysAgo(n: number, h = 9): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(h, 0, 0, 0);
  return d;
}

function daysAhead(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(12, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

async function main() {
  if (process.env.NODE_ENV === 'production' || process.env.ISUSU_ALLOW_DEMO_SEED !== '1') {
    throw new Error('Demo seed requires explicit opt-in and a non-production database');
  }
  // PostgreSQL fixture seeding is only permitted against the disposable CI service.
  const dbUrl=process.env.DATABASE_URL??'';
  if(/^postgres(?:ql)?:/i.test(dbUrl)) {
    const url=new URL(dbUrl);
    if(process.env.CI!=='true'||url.hostname!=='127.0.0.1'||url.port!=='5432'||url.pathname!=='/isusu_ci'||url.username!=='isusu_ci'||url.searchParams.get('schema')!=='public') throw new Error('PostgreSQL demo seed restricted to isolated CI fixture');
  }
  if(await prisma.accountCatalogReview.count()||await prisma.statementComparisonReview.count()||await prisma.cashCustodyEvidence.count()||await prisma.openingBalanceReview.count()||await prisma.accountingPeriodClose.count()||await prisma.individualSavingsReceipt.count()||await prisma.internalTransferReceipt.count()||await prisma.cashCollection.count()||await prisma.cashIntakeReconciliation.count()||await prisma.payrollAccrualPosting.count())throw new Error('Refusing to reseed a database with accounting cutoff evidence');
  if(await prisma.loanRepaymentReversal.count()||await prisma.loanRepaymentCorrectionReview.count())throw new Error('Refusing to reseed a database with repayment correction evidence');
  if(await prisma.auditLog.count())throw new Error('Refusing to reseed a database with recorded audit history');
  console.log('Seeding iSusuPro database…');

  // Wipe in FK-safe order
  await prisma.statementComparisonReview.deleteMany();
  await prisma.accountCatalogReview.deleteMany();
  await prisma.journalLine.deleteMany();
  await prisma.journalEntry.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.loanApprovalRequest.deleteMany();
  await prisma.loanAppraisal.deleteMany();
  await prisma.loanApplication.deleteMany();
  await prisma.txn.deleteMany();
  await prisma.loanRepayment.deleteMany();
  await prisma.loan.deleteMany();
  await prisma.loanProduct.deleteMany();
  await prisma.contribution.deleteMany();
  await prisma.susuPayoutReceipt.deleteMany();
  await prisma.susuPayoutDraft.deleteMany();
  await prisma.susuCycleAuthorization.deleteMany();
  await prisma.susuCycleDraft.deleteMany();
  await prisma.susuMembership.deleteMany();
  await prisma.susuGroup.deleteMany();
  await prisma.wallet.deleteMany();
  await prisma.apiNotification.deleteMany();
  await prisma.tier2Membership.deleteMany();
  await prisma.tier2Provider.deleteMany();
  await prisma.payrollDraftCorrection.deleteMany();
  await prisma.payrollDraftRun.deleteMany();
  await prisma.payrollSalaryAmendment.deleteMany();
  await prisma.payrollSalaryVersion.deleteMany();
  await prisma.payrollEligibilityVersion.deleteMany();
  await prisma.payrollStatutoryIdentityVersion.deleteMany();
  await prisma.tier3PeriodReview.deleteMany();
  await prisma.tier3ElectionReview.deleteMany();
  await prisma.tier3SchemeReview.deleteMany();
  await prisma.tier3Election.deleteMany();
  await prisma.tier3Scheme.deleteMany();
  await prisma.payrollStaff.deleteMany();
  await prisma.authSession.deleteMany();
  await prisma.user.deleteMany();

  // ---- Users (one per portal — matches the client demo list) ----
  const usersData = [
    { id: 'usr-001', name: 'Ama Mensah', email: 'ama.mensah@gmail.com', phone: '0241234567', role: 'customer', kycLevel: 'full', memberSince: '2024-03-15', location: 'Accra, Greater Accra', branch: 'Accra Central' },
    { id: 'usr-002', name: 'Kwame Asante', email: 'kwame.asante@yahoo.com', phone: '0209876543', role: 'customer', kycLevel: 'basic', memberSince: '2024-06-20', location: 'Kumasi, Ashanti' },
    { id: 'usr-003', name: 'Patricia Ampah', email: 'pat.ampah@gmail.com', phone: '0246677889', role: 'treasurer', kycLevel: 'full', memberSince: '2023-06-10', location: 'Accra, Greater Accra', branch: 'Accra Central' },
    { id: 'usr-004', name: 'Emmanuel Osei', email: 'emma.osei@gmail.com', phone: '0265566778', role: 'agent', kycLevel: 'full', memberSince: '2023-08-15', location: 'Accra, Greater Accra', branch: 'Accra Central' },
    { id: 'usr-005', name: 'Nana Ampofo', email: 'nana.ampofo@isusupro.com', phone: '0201110001', role: 'branch_manager', kycLevel: 'full', memberSince: '2022-01-10', location: 'Accra, Greater Accra', branch: 'Accra Central' },
    { id: 'usr-006', name: 'Efua Sarpong', email: 'efua.sarpong@isusupro.com', phone: '0201110002', role: 'loan_officer', kycLevel: 'full', memberSince: '2022-04-18', location: 'Accra, Greater Accra', branch: 'Accra Central' },
    { id: 'usr-007', name: 'Yaw Antwi', email: 'yaw.antwi@isusupro.com', phone: '0201110003', role: 'teller', kycLevel: 'full', memberSince: '2023-02-06', location: 'Accra, Greater Accra', branch: 'Accra Central' },
    { id: 'usr-008', name: 'Abena Frimpong', email: 'abena.frimpong@isusupro.com', phone: '0201110004', role: 'field_supervisor', kycLevel: 'full', memberSince: '2022-09-01', location: 'Kumasi, Ashanti', branch: 'Kumasi Adum' },
    { id: 'usr-009', name: 'Kwesi Nyarko', email: 'kwesi.nyarko@isusupro.com', phone: '0201110005', role: 'accountant', kycLevel: 'full', memberSince: '2021-11-15', location: 'Accra, Greater Accra', branch: 'Head Office' },
    { id: 'usr-010', name: 'Gifty Owusu', email: 'gifty.owusu@isusupro.com', phone: '0201110006', role: 'compliance_officer', kycLevel: 'full', memberSince: '2022-07-22', location: 'Accra, Greater Accra', branch: 'Head Office' },
    { id: 'usr-011', name: 'Daniel Tetteh', email: 'dan.tetteh@isusupro.com', phone: '0278899001', role: 'admin', kycLevel: 'full', memberSince: '2023-01-01', location: 'Accra, Greater Accra', branch: 'Head Office' },
  ];
  for (const u of usersData) {
    await prisma.user.create({ data: { ...u, passwordHash: hash() } });
  }

  // ---- Wallets (pesewas) ----
  await prisma.wallet.createMany({
    data: [
      { id: 'wal-001', userId: 'usr-001', type: 'main', balanceP: toP(4520), isDefault: true, provider: 'MTN Mobile Money', accountRef: '0241234567' },
      { id: 'wal-002', userId: 'usr-001', type: 'savings', balanceP: toP(1200) },
      { id: 'wal-003', userId: 'usr-002', type: 'main', balanceP: toP(3100), isDefault: true, provider: 'MTN Mobile Money', accountRef: '0209876543' },
    ],
  });

  // ---- Transactions ----
  const txns = [
    { id: 'txn-001', userId: 'usr-001', type: 'susu_contribution', amountGhs: 500, date: daysAgo(2, 9), description: 'Daily contribution - Makola Market Women', reference: 'SP-M005-B1C2D3', category: 'Susu', balanceAfter: 4020 },
    { id: 'txn-002', userId: 'usr-001', type: 'susu_payout', amountGhs: 10000, date: daysAgo(4, 16), description: 'Susu payout received - Round 11', reference: 'SP-P001-J1K2L3', category: 'Susu', balanceAfter: 4600 },
    { id: 'txn-003', userId: 'usr-001', type: 'withdrawal', amountGhs: 500, date: daysAgo(5, 15), description: 'Withdrawal to Telecel Cash', reference: 'SP-W001-V4W5X6', category: 'Wallet', balanceAfter: 5900, counterpart: 'Telecel Cash' },
    { id: 'txn-004', userId: 'usr-001', type: 'loan_repayment', amountGhs: 1350, date: daysAgo(8, 14), description: 'Monthly loan repayment - Business Loan', reference: 'SP-L002-E4F5G6', category: 'Loan', balanceAfter: 5900 },
    { id: 'txn-005', userId: 'usr-001', type: 'airtime', amountGhs: 50, date: daysAgo(9, 18), description: 'MTN airtime top-up', reference: 'SP-A001-M3N4O5', category: 'Airtime', balanceAfter: 7250 },
    { id: 'txn-006', userId: 'usr-001', type: 'bill', amountGhs: 350, date: daysAgo(11, 11), description: 'DSTV subscription payment', reference: 'SP-B002-P7Q8R9', category: 'Bills', balanceAfter: 4068 },
    { id: 'txn-007', userId: 'usr-001', type: 'transfer', amountGhs: 200, date: daysAgo(13, 12), description: 'Transfer to 0209876543', reference: 'SP-T001-S1T2U3', category: 'Transfer', balanceAfter: 6400, counterpart: '0209876543' },
    { id: 'txn-008', userId: 'usr-001', type: 'deposit', amountGhs: 2000, date: daysAgo(1, 10), description: 'Deposit via MTN MoMo', reference: 'SP-D001-A1B2C3', category: 'Wallet', balanceAfter: 4520, counterpart: 'MTN MoMo' },
  ];
  for (const t of txns) {
    await prisma.txn.create({
      data: {
        id: t.id, userId: t.userId, type: t.type, amountP: toP(t.amountGhs), currency: 'GHS',
        status: 'completed', date: t.date, description: t.description, reference: t.reference,
        category: t.category, balanceAfterP: toP(t.balanceAfter), counterpartName: t.counterpart,
      },
    });
  }

  // ---- Susu groups + contributions ----
  await prisma.susuGroup.createMany({
    data: [
      { id: 'grp-001', name: 'Makola Market Women', description: 'Daily savings group for Makola market traders', contributionFrequency: 'daily', contributionAmountP: toP(500), memberCount: 12, currentRound: 11, totalRounds: 12, nextPayoutDate: daysAhead(3), myRole: 'member', status: 'active' },
      { id: 'grp-002', name: 'Kaneshie Traders Union', description: 'Weekly susu group for Kaneshie traders', contributionFrequency: 'weekly', contributionAmountP: toP(3000), memberCount: 8, currentRound: 4, totalRounds: 8, nextPayoutDate: daysAhead(9), myRole: 'treasurer', status: 'active' },
    ],
  });
  await prisma.susuMembership.createMany({data:[{groupId:"grp-001",userId:"usr-001",role:"member"},{groupId:"grp-002",userId:"usr-001",role:"member"},{groupId:"grp-002",userId:"usr-003",role:"treasurer"}]});
  // Reconciled synthetic group for cycle planning regression only.
  await prisma.susuGroup.create({data:{id:'grp-cycle-qa',name:'Synthetic cycle QA',description:'Synthetic fixture; not an approved savings product',contributionFrequency:'weekly',contributionAmountP:1250,memberCount:2,currentRound:1,totalRounds:2,status:'active'}});
  await prisma.susuMembership.createMany({data:[{groupId:'grp-cycle-qa',userId:'usr-001',role:'member'},{groupId:'grp-cycle-qa',userId:'usr-002',role:'member'},{groupId:'grp-cycle-qa',userId:'usr-003',role:'treasurer'}]});
  // Disposable CI-only fixture: prior schedule review, actual collections exercised by API tests.
  if(process.env.CI==='true'){
    const firstPeriod=new Date().toISOString().slice(0,10),members=['usr-001','usr-002'];
    await prisma.susuGroup.create({data:{id:'grp-payout-qa',name:'Synthetic funded round QA',description:'CI-only payout reconciliation fixture',contributionFrequency:'daily',contributionAmountP:100,memberCount:2,currentRound:1,totalRounds:2,status:'active'}});
    await prisma.susuMembership.createMany({data:[{groupId:'grp-payout-qa',userId:members[0],role:'member'},{groupId:'grp-payout-qa',userId:members[1],role:'member'},{groupId:'grp-payout-qa',userId:'usr-003',role:'treasurer'}]});
    const snapshot=planCycle({members,order:members,memberCount:2,totalRounds:2,frequency:'daily',amountP:100,firstPeriod,periodsPerRound:1,today:daysAgo(1).toISOString().slice(0,10)});
    const draft=await prisma.susuCycleDraft.create({data:{groupId:'grp-payout-qa',revision:1,status:'reviewed',preparedBy:'usr-003',reviewedBy:'usr-009',reviewedAt:new Date(),reviewNote:'Synthetic schedule evidence',snapshotJson:JSON.stringify(snapshot)}});
    await prisma.susuCycleAuthorization.create({data:{groupId:'grp-payout-qa',draftId:draft.id,authorizedBy:'usr-011',note:'Synthetic schedule only'}});
  }
  await prisma.contribution.createMany({
    data: [
      { id: 'sc-001', groupId: 'grp-001', groupName: 'Makola Market Women', memberId: 'usr-001', memberName: 'Ama Mensah', amountP: toP(500), date: daysAgo(2, 9), status: 'paid', collectedByName: 'Self Payment', round: 11 },
      { id: 'sc-002', groupId: 'grp-001', groupName: 'Makola Market Women', memberId: 'usr-001', memberName: 'Ama Mensah', amountP: toP(500), date: daysAgo(3, 9), status: 'paid', collectedByName: 'Agent Emmanuel', round: 11 },
      { id: 'sc-003', groupId: 'grp-002', groupName: 'Kaneshie Traders Union', memberId: 'usr-001', memberName: 'Ama Mensah', amountP: toP(3000), date: daysAgo(6, 10), status: 'paid', collectedByName: 'Self Payment', round: 4 },
    ],
  });

  // ---- Loans ----
  await prisma.loan.createMany({
    data: [
      { id: 'ln-001', applicantId: 'usr-001', applicantName: 'Ama Mensah', applicantPhone: '0241234567', type: 'business', amountP: toP(15000), interestRate: 8, term: 12, termUnit: 'months', status: 'active', monthlyPaymentP: toP(1350), remainingBalanceP: toP(10125), totalPaidP: toP(5400), nextPaymentDate: daysAhead(6), startDate: daysAgo(340).toISOString().slice(0, 10), endDate: daysAhead(25), purpose: 'Expand provision store inventory', creditScore: 78, branch: 'Accra Central', disbursementMethod: 'momo', disbursedAt: daysAgo(340) },
      { id: 'ln-003', applicantId: 'usr-002', applicantName: 'Kwame Asante', applicantPhone: '0209876543', type: 'susu-backed', amountP: toP(3000), interestRate: 5, term: 3, termUnit: 'months', status: 'pending', monthlyPaymentP: toP(1025), remainingBalanceP: toP(3000), totalPaidP: 0, purpose: 'Restock clothing inventory', creditScore: 65, branch: 'Kumasi Adum', disbursementMethod: 'momo' },
      { id: 'ln-002', applicantId: 'usr-001', applicantName: 'Ama Mensah', applicantPhone: '0241234567', type: 'education', amountP: toP(5000), interestRate: 6, term: 6, termUnit: 'months', status: 'repaid', monthlyPaymentP: toP(860), remainingBalanceP: 0, totalPaidP: toP(5160), startDate: daysAgo(300).toISOString().slice(0, 10), endDate: daysAgo(130).toISOString().slice(0, 10), purpose: 'Children school fees payment', creditScore: 78, branch: 'Accra Central', disbursementMethod: 'momo', disbursedAt: daysAgo(300) },
    ],
  });

  // ---- Loan products (mirrors the client catalog) ----
  await prisma.loanProduct.createMany({
    data: [
      { id: 'lp-001', code: 'quick-susu', name: 'Quick Susu Loan', description: 'Fast loans backed by your susu savings history', minAmountP: toP(500), maxAmountP: toP(5000), interestRate: 5, minTerm: 1, maxTerm: 6, termUnit: 'months', processingFeePercent: 0, autoApprove: false, repaymentFrequency: 'monthly' },
      { id: 'lp-002', code: 'business-expansion', name: 'Business Expansion', description: 'Capital for growing your business', minAmountP: toP(2000), maxAmountP: toP(50000), interestRate: 8, minTerm: 3, maxTerm: 24, termUnit: 'months', processingFeePercent: 1, autoApprove: false, repaymentFrequency: 'monthly' },
      { id: 'lp-003', code: 'education', name: 'Education Loan', description: 'Support your children education expenses', minAmountP: toP(1000), maxAmountP: toP(20000), interestRate: 6, minTerm: 3, maxTerm: 12, termUnit: 'months', processingFeePercent: 0, autoApprove: false, repaymentFrequency: 'monthly' },
      { id: 'lp-004', code: 'emergency', name: 'Emergency Loan', description: 'For unexpected urgent financial needs', minAmountP: toP(200), maxAmountP: toP(3000), interestRate: 10, minTerm: 1, maxTerm: 3, termUnit: 'months', processingFeePercent: 0, autoApprove: false, repaymentFrequency: 'monthly' },
      { id: 'lp-005', code: 'market-stall', name: 'Market Stall Loan', description: 'Finance your market stall setup or renovation', minAmountP: toP(3000), maxAmountP: toP(30000), interestRate: 7, minTerm: 6, maxTerm: 18, termUnit: 'months', processingFeePercent: 1, autoApprove: false, repaymentFrequency: 'monthly' },
      { id: 'lp-006', code: 'instant-micro', name: 'Instant Micro Loan', description: 'Get instant cash via mobile money in under 2 minutes. No guarantor, no paperwork.', minAmountP: toP(50), maxAmountP: toP(2000), interestRate: 5, minTerm: 7, maxTerm: 30, termUnit: 'days', processingFeePercent: 2, autoApprove: true, repaymentFrequency: 'daily' },
    ],
  });

  // ---- Notifications ----
  await prisma.apiNotification.createMany({
    data: [
      { id: 'ntf-001', userId: 'usr-001', title: 'Payout Processing — Makola Queens', message: 'Round 8 payout of ₵400.00 has been initiated via MTN MoMo. Expected completion within 30 minutes.', type: 'info', date: daysAgo(0, 8), read: false, category: 'payouts' },
      { id: 'ntf-002', userId: 'usr-001', title: 'Contribution Confirmed', message: 'Your daily contribution of ₵500.00 to Makola Market Women was received. Round 11 of 12.', type: 'success', date: daysAgo(1, 10), read: false, category: 'susu' },
      { id: 'ntf-003', userId: 'usr-001', title: 'Loan Payment Reminder', message: 'Your business loan payment of ₵1,350.00 is due in 6 days.', type: 'warning', date: daysAgo(1, 7), read: false, category: 'loans' },
      { id: 'ntf-004', userId: 'usr-001', title: 'Welcome to iSusuPro', message: 'Your account was successfully created. Complete KYC to unlock higher limits.', type: 'success', date: daysAgo(30), read: true, category: 'account' },
    ],
  });

  const counts = {
    users: await prisma.user.count(),
    wallets: await prisma.wallet.count(),
    txns: await prisma.txn.count(),
    loans: await prisma.loan.count(),
    products: await prisma.loanProduct.count(),
    groups: await prisma.susuGroup.count(),
    contributions: await prisma.contribution.count(),
    notifications: await prisma.apiNotification.count(),
  };
  console.log('Seed complete:', counts);
}

main()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
