// ============================================
// iSusuPro Ghana API — Domain Types
// ============================================

export type Role = 'customer' | 'agent' | 'treasurer' | 'admin' | 'loan_officer' | 'branch_manager' | 'accountant' | 'teller' | 'field_supervisor' | 'compliance_officer';
export type KycLevel = 'none' | 'basic' | 'full';

export interface ApiUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  kycLevel: KycLevel;
  memberSince: string;
  location?: string;
  branch?: string;
  passwordHash?: string; // never serialized out
}

export interface Wallet {
  id: string;
  userId: string;
  type: 'main' | 'savings';
  balance: number;
  currency: 'GHS';
  status?:string;
  isDefault?:boolean;
}

export interface Txn {
  id: string;
  userId: string;
  type: 'deposit' | 'withdrawal' | 'transfer' | 'susu_contribution' | 'susu_payout' | 'loan_repayment' | 'loan_disbursement' | 'fee' | 'airtime' | 'bill' | 'individual_savings_save' | 'individual_savings_release' | 'internal_transfer_received';
  amount: number;
  currency: 'GHS';
  status: 'completed' | 'pending' | 'failed';
  date: string;
  description: string;
  reference: string;
  category: string;
  balanceAfter: number;
  counterpartName?: string;
}

export interface SusuGroup {
  id: string;
  name: string;
  description: string;
  contributionFrequency: 'daily' | 'weekly';
  contributionAmount: number;
  memberCount: number;
  currentRound: number;
  totalRounds: number;
  nextPayoutDate: string;
  myRole: 'member' | 'treasurer';
  status: 'active' | 'completed';
}

export interface Contribution {
  id: string;
  groupId: string;
  groupName: string;
  memberId: string;
  memberName: string;
  amount: number;
  date: string;
  status: 'paid' | 'pending';
  collectedByName: string;
  round: number;
}

export type LoanStatus = 'pending' | 'active' | 'approved' | 'rejected' | 'repaid';

export interface Loan {
  id: string;
  applicantId: string;
  applicantName: string;
  applicantPhone: string;
  type: 'business' | 'personal' | 'education' | 'emergency' | 'susu-backed';
  amount: number;
  interestRate: number;
  term: number;
  termUnit: 'months' | 'weeks' | 'days';
  status: LoanStatus;
  monthlyPayment: number;
  remainingBalance: number;
  totalPaid: number;
  nextPaymentDate: string;
  startDate: string;
  endDate: string;
  purpose: string;
  creditScore: number;
  branch: string;
  disbursementMethod: 'momo' | 'mtn' | 'telecel' | 'at' | 'bank' | 'wallet';
  rejectionReason?: string;
  reviewedBy?: string;
  reviewDate?: string;
  disbursedAt?: string;
}

export interface ApiNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  date: string;
  read: boolean;
  category: string;
}

export interface JwtPayload {
  sub: string;
  jti?: string;
  phone: string;
  role: Role;
  name: string;
}

// ---- Loan workflow (officer pipeline / BM desk / admin book) ----
export type PipelineStage = 'new' | 'documents_pending' | 'field_visit' | 'appraisal' | 'recommended' | 'approved' | 'rejected' | 'disbursed';

export interface PipelineApplication {
  id: string;
  loanId: string;
  applicantId: string;
  applicantName: string;
  phone: string;
  productName: string;
  amount: number; // GHS
  tenorMonths: number;
  purpose: string;
  stage: PipelineStage;
  submittedDate: string;
  branch?: string;
  dailyRate?: number;
  officerName?: string;
  appraisal?: PipelineAppraisal;
  bmDecision?: { status: string; appraisalScore: number; creditGrade: string; officerRecommendation: string; decisionDate: string };
}

export interface PipelineAppraisal {
  character: number; capacity: number; capital: number; collateral: number; conditions: number;
  fieldVisitDate?: string; businessLocation?: string; notes?: string;
  recommendation: 'approve' | 'reject' | 'reduce_amount';
  recommendedAmount?: number;
  officerName: string;
  aiRationale?: string;
  aiFlags?: string[];
  aiAssistedAt?: string;
}

export interface JournalLineDto {
  account: string;
  debit?: number; // GHS
  credit?: number; // GHS
  memo?: string;
}

export interface JournalEntryDto {
  id: string;
  entryNo: string;
  date: string;
  memo: string;
  postedBy: string;
  source?: string;
  lines: JournalLineDto[];
}

export interface AuditEntryDto {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detail?: Record<string, unknown>;
  detailStatus?: 'withheld'|'absent'|'available'|'invalid';
  createdAt: string;
}

export type DurationString = `${number}s` | `${number}m` | `${number}h` | `${number}d`;
