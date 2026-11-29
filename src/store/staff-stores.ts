// ============================================
// iSusuPro Ghana — Staff Portal Stores
// Branch Manager · Loan Officer · Teller ·
// Field Supervisor · Accountant · Compliance Officer
// ============================================

'use client';

import { create } from 'zustand';
import { apiFetch } from '@/lib/api-client';
import { persist } from 'zustand/middleware';
import {
  mockStaff, mockLoanApprovals, mockBranchTargets,
  mockLoanApplications, mockAppraisals, mockPortfolio,
  mockTellerDrawer, mockCounterQueue, mockVaultTransfers, mockEODLines,
  mockSupervisedAgents, mockRoutes, mockSpotChecks,
  mockLedgerEntries, mockChartOfAccounts, mockStatements, mockReconciliations,
  mockAMLAlerts, mockSTRs, mockBOGReturns,
} from '@/lib/staff-data';
import type {
  StaffMember, LoanApprovalRequest, BranchTarget,
  LoanApplication, LoanAppraisal, PortfolioLoan,
  TellerDrawer, CounterTransaction, VaultTransfer, EODReconciliationLine,
  SupervisedAgent, SupervisorRoute, SpotCheck,
  LedgerEntry, ChartOfAccount, FinancialStatement, BankReconciliation,
  AMLAlert, STRReport, BOGReturn, PortalId, User,
  ServerJournalEntry, ServerAuditEntry,
} from '@/lib/types';

function staffUser(portal: PortalId, name: string, email: string, phone: string, branch: string): User {
  return {
    id: `usr-${portal}`,
    name,
    email,
    phone,
    role: portal,
    kycLevel: 'full',
    memberSince: '2022-06-01',
    location: branch,
    branch,
  };
}

// ---------------- BRANCH MANAGER ----------------
interface BranchManagerState {
  user: User;
  activePage: string;
  staff: StaffMember[];
  approvals: LoanApprovalRequest[];
  targets: BranchTarget[];
  setActivePage: (page: string) => void;
  /** Merge the logged-in staff persona into the store user (keeps other fields). */
  setUser: (patch: Partial<User>) => void;
  decideApproval: (id: string, decision: 'approved' | 'rejected') => void;
  /** Officer-recommended applications arrive here for the BM's decision. */
  receiveApproval: (req: LoanApprovalRequest) => void;
  updateStaffStatus: (id: string, status: StaffMember['status']) => void;
  addTarget: (target: Omit<BranchTarget, 'id'>) => void;
}

export const useBranchManagerStore = create<BranchManagerState>()(
  persist(
    (set, get) => ({
      user: staffUser('branch-manager', 'Kwame Osei', 'kwame.osei@isusupro.com', '024 000 1001', 'Makola Branch, Accra'),
      activePage: 'dashboard',
      staff: mockStaff,
      approvals: mockLoanApprovals,
      targets: mockBranchTargets,
      setActivePage: (page) => set({ activePage: page }),
      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),
      decideApproval: async (id, decision) => {
        // Server-first for API-created applications: the decision is recorded
        // in the audit trail server-side. Demo requests 404 → local only.
        const req0 = get().approvals.find((a) => a.id === id);
        if (req0?.loanId) {
          try {
            await apiFetch(`/api/v1/loans/${req0.loanId}/bm-decision`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ decision: decision === 'approved' ? 'approve' : 'reject' }),
            });
          } catch (err) {
            const status = (err as { status?: number }).status;
            if (process.env.NODE_ENV === "production" || (status && status !== 404)) {
              // Server rejected the decision (already decided / no request)
              return;
            }
          }
        }
        set((s) => ({
          approvals: s.approvals.map((a) => (a.id === id ? { ...a, status: decision } : a)),
        }));
        // The decision flows back into the officer's pipeline so the officer
        // and the loan book stay in step with the manager's call.
        const req = get().approvals.find((a) => a.id === id);
        if (!req?.applicationId) return;
        useLoanOfficerStore.setState((s) => ({
          applications: s.applications.map((a) =>
            a.id === req.applicationId && a.stage !== 'disbursed'
              ? { ...a, stage: decision === 'approved' ? ('approved' as const) : ('rejected' as const) }
              : a
          ),
        }));
      },
      receiveApproval: (req) => set((s) => ({
        approvals: [req, ...s.approvals],
      })),
      updateStaffStatus: (id, status) => set((s) => ({
        staff: s.staff.map((m) => (m.id === id ? { ...m, status } : m)),
      })),
      addTarget: (target) => set((s) => ({
        targets: [{ ...target, id: `tgt-${Date.now()}` }, ...s.targets],
      })),
    }),
    { name: 'isusupro-bm' }
  )
);

// ---------------- LOAN OFFICER ----------------
interface LoanOfficerState {
  user: User;
  activePage: string;
  applications: LoanApplication[];
  appraisals: LoanAppraisal[];
  portfolio: PortfolioLoan[];
  setActivePage: (page: string) => void;
  /** Merge the logged-in staff persona into the store user (keeps other fields). */
  setUser: (patch: Partial<User>) => void;
  advanceStage: (id: string, stage: LoanApplication['stage']) => void;
  /** Customer-channel intake: a newly submitted application enters the pipeline. */
  receiveApplication: (app: LoanApplication) => void;
  saveAppraisal: (appraisal: LoanAppraisal) => void;
  recordFollowUp: (id: string, arrearsDays: number) => void;
}

export const useLoanOfficerStore = create<LoanOfficerState>()(
  persist(
    (set, get) => ({
      user: staffUser('loan-officer', 'Kwabena Mensah', 'kwabena.mensah@isusupro.com', '024 412 8890', 'Makola Branch, Accra'),
      activePage: 'dashboard',
      applications: mockLoanApplications,
      appraisals: mockAppraisals,
      portfolio: mockPortfolio,
      setActivePage: (page) => set({ activePage: page }),
      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),
      advanceStage: async (id, stage) => {
        const app0 = get().applications.find((a) => a.id === id);
        // Server-first: the pipeline state machine (stage order, BM handoff
        // at 'recommended') is enforced server-side for API applications.
        if (app0?.loanId) {
          try {
            await apiFetch(`/api/v1/loans/${app0.loanId}/advance`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ stage }),
            });
          } catch (err) {
            const status = (err as { status?: number }).status;
            if (process.env.NODE_ENV === "production" || (status && status !== 404)) {
              // Server refused the transition (order violation / terminal) —
              // keep the local pipeline in step with the server and stop.
              return;
            }
          }
        }
        set((s) => ({
          applications: s.applications.map((a) => (a.id === id ? { ...a, stage } : a)),
        }));
        if (stage !== 'recommended') return;
        // Hand off to the branch manager: a recommended application becomes a
        // pending BM approval request, scored from the officer's 5C appraisal.
        const app = get().applications.find((a) => a.id === id);
        if (!app || !app.loanId) return;
        const bm = useBranchManagerStore.getState();
        if (bm.approvals.some((r) => r.loanId === app.loanId)) return; // already handed off
        const appraisal = get().appraisals.find((vc) => vc.applicationId === app.id);
        const scores = appraisal
          ? [appraisal.character, appraisal.capacity, appraisal.capital, appraisal.collateral, appraisal.conditions]
          : null;
        const appraisalScore = scores
          ? Math.round((scores.reduce((sum, c) => sum + c, 0) / scores.length) * 20)
          : 60;
        const creditGrade =
          appraisalScore >= 80 ? 'A' : appraisalScore >= 70 ? 'B' : appraisalScore >= 60 ? 'C' : appraisalScore >= 50 ? 'D' : 'E';
        const monthlyDeduction = Math.round((app.amount / Math.max(1, app.tenorMonths)) * 100) / 100;
        bm.receiveApproval({
          id: `lar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          applicationId: app.id,
          loanId: app.loanId,
          applicantName: app.applicantName,
          applicantId: 'usr-001',
          productName: app.productName,
          amount: app.amount,
          tenorMonths: app.tenorMonths,
          interestRate: 8,
          officerRecommendation: (appraisal?.recommendation === 'reject' ? 'reject' : appraisal?.recommendation === 'reduce_amount' ? 'review' : 'approve') as LoanApprovalRequest['officerRecommendation'],
          officerName: get().user.name,
          appraisalScore,
          creditGrade,
          status: 'pending_bm',
          requestDate: new Date().toISOString().split('T')[0],
          purpose: app.purpose,
          monthlyDeduction,
        });
      },
      receiveApplication: (app) => set((s) => ({
        applications: [app, ...s.applications],
      })),
      saveAppraisal: async (appraisal) => {
        const app = get().applications.find((a) => a.id === appraisal.applicationId);
        if (app?.loanId) {
          try {
            await apiFetch(`/api/v1/loans/${app.loanId}/appraise`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                character: appraisal.character, capacity: appraisal.capacity,
                capital: appraisal.capital, collateral: appraisal.collateral,
                conditions: appraisal.conditions,
                fieldVisitDate: appraisal.fieldVisitDate,
                businessLocation: appraisal.businessLocation,
                notes: appraisal.notes,
                recommendation: appraisal.recommendation,
                recommendedAmount: appraisal.recommendedAmount,
                aiRationale: appraisal.aiRationale,
                aiFlags: appraisal.aiFlags ? JSON.stringify(appraisal.aiFlags) : undefined,
              }),
            });
          } catch {
            /* demo application or offline — local save below */
          }
        }
        set((s) => {
          const exists = s.appraisals.some((a) => a.id === appraisal.id);
          return {
            appraisals: exists
              ? s.appraisals.map((a) => (a.id === appraisal.id ? appraisal : a))
              : [appraisal, ...s.appraisals],
          };
        });
      },
      recordFollowUp: (id, arrearsDays) => set((s) => ({
        portfolio: s.portfolio.map((p) =>
          p.id === id
            ? {
                ...p,
                arrearsDays,
                classification:
                  arrearsDays === 0 ? 'current' :
                  arrearsDays <= 30 ? 'watch' :
                  arrearsDays <= 60 ? 'substandard' :
                  arrearsDays <= 90 ? 'doubtful' : 'loss',
              }
            : p
        ),
      })),
    }),
    { name: 'isusupro-lo' }
  )
);

// ---------------- TELLER ----------------
interface TellerState {
  user: User;
  activePage: string;
  drawer: TellerDrawer;
  queue: CounterTransaction[];
  transfers: VaultTransfer[];
  eodLines: EODReconciliationLine[];
  setActivePage: (page: string) => void;
  /** Merge the logged-in staff persona into the store user (keeps other fields). */
  setUser: (patch: Partial<User>) => void;
  processNext: (id: string, status: CounterTransaction['status']) => void;
  serveCustomer: (tx: Omit<CounterTransaction, 'id' | 'queueNo' | 'time' | 'status'>) => void;
  requestTransfer: (tx: Omit<VaultTransfer, 'id' | 'status' | 'date' | 'requestedBy'>) => void;
  markTransferStatus: (id: string, status: VaultTransfer['status']) => void;
  countCash: (notes: { note: number; count: number }[]) => void;
  setEODCounted: (id: string, counted: number) => void;
}

export const useTellerStore = create<TellerState>()(
  persist(
    (set) => ({
      user: staffUser('teller', 'Akua Sarpong', 'akua.sarpong@isusupro.com', '055 210 4471', 'Makola Branch, Accra'),
      activePage: 'dashboard',
      drawer: mockTellerDrawer,
      queue: mockCounterQueue,
      transfers: mockVaultTransfers,
      eodLines: mockEODLines,
      setActivePage: (page) => set({ activePage: page }),
      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),
      processNext: (id, status) => set((s) => ({
        queue: s.queue.map((q) => (q.id === id ? { ...q, status } : q)),
      })),
      serveCustomer: (tx) => set((s) => {
        const maxQueue = s.queue.reduce((m, q) => Math.max(m, q.queueNo), 0);
        const now = new Date();
        const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        return {
          queue: [{ ...tx, id: `cqx-${Date.now()}`, queueNo: maxQueue + 1, time, status: 'completed' }, ...s.queue],
          drawer: {
            ...s.drawer,
            cashIn: tx.type === 'withdrawal' ? s.drawer.cashIn : s.drawer.cashIn + tx.amount,
            cashOut: tx.type === 'withdrawal' ? s.drawer.cashOut + tx.amount : s.drawer.cashOut,
            expectedBalance:
              tx.type === 'withdrawal'
                ? s.drawer.expectedBalance - tx.amount
                : s.drawer.expectedBalance + tx.amount,
          },
        };
      }),
      requestTransfer: (tx) => set((s) => ({
        transfers: [{ ...tx, id: `vtx-${Date.now()}`, status: 'requested', date: '2026-10-25', requestedBy: s.user.name }, ...s.transfers],
      })),
      markTransferStatus: (id, status) => set((s) => ({
        transfers: s.transfers.map((t) =>
          t.id === id
            ? {
                ...t,
                status,
                // Dual-control audit trail: record who approved (or advanced)
                // the movement once it leaves 'requested'.
                approvedBy: status === 'requested' ? t.approvedBy : (t.approvedBy ?? s.user.name),
              }
            : t
        ),
      })),
      countCash: (notes) => set((s) => {
        const counted = notes.reduce((sum, n) => sum + n.note * n.count, 0);
        return {
          drawer: {
            ...s.drawer,
            currencyNotes: notes,
            countedBalance: counted,
            variance: counted - s.drawer.expectedBalance,
          },
        };
      }),
      setEODCounted: (id, counted) => set((s) => ({
        eodLines: s.eodLines.map((l) =>
          l.id === id ? { ...l, countedTotal: counted, variance: counted - l.systemTotal } : l
        ),
      })),
    }),
    { name: 'isusupro-teller' }
  )
);

// ---------------- FIELD SUPERVISOR ----------------
interface FieldSupervisorState {
  user: User;
  activePage: string;
  agents: SupervisedAgent[];
  routes: SupervisorRoute[];
  spotChecks: SpotCheck[];
  setActivePage: (page: string) => void;
  /** Merge the logged-in staff persona into the store user (keeps other fields). */
  setUser: (patch: Partial<User>) => void;
  reassignRoute: (routeId: string, agentId: string) => void;
  markStop: (routeId: string, customerName: string, status: 'pending' | 'collected' | 'missed') => void;
  logSpotCheck: (check: Omit<SpotCheck, 'id' | 'verifiedBy' | 'date'>) => void;
  nudgeAgent: (agentId: string) => void;
}

export const useFieldSupervisorStore = create<FieldSupervisorState>()(
  persist(
    (set) => ({
      user: staffUser('field-supervisor', 'Yaw Boateng', 'yaw.boateng@isusupro.com', '020 778 3320', 'Makola Branch, Accra'),
      activePage: 'dashboard',
      agents: mockSupervisedAgents,
      routes: mockRoutes,
      spotChecks: mockSpotChecks,
      setActivePage: (page) => set({ activePage: page }),
      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),
      reassignRoute: (routeId, agentId) => set((s) => {
        const agent = s.agents.find((a) => a.id === agentId);
        return {
          routes: s.routes.map((r) =>
            r.id === routeId
              ? { ...r, agentId, agentName: agent?.name ?? r.agentName, status: 'assigned' }
              : r
          ),
        };
      }),
      markStop: (routeId, customerName, status) => set((s) => ({
        routes: s.routes.map((r) =>
          r.id === routeId
            ? {
                ...r,
                stops: r.stops.map((st) => (st.customerName === customerName ? { ...st, status } : st)),
                collectedToday:
                  status === 'collected'
                    ? r.collectedToday + (r.stops.find((st) => st.customerName === customerName)?.amount ?? 0)
                    : r.collectedToday,
              }
            : r
        ),
      })),
      logSpotCheck: (check) => set((s) => ({
        spotChecks: [{ ...check, id: `sc-${Date.now()}`, verifiedBy: s.user.name, date: '2026-10-25' }, ...s.spotChecks],
      })),
      nudgeAgent: (agentId) => set((s) => ({
        agents: s.agents.map((a) =>
          a.id === agentId ? { ...a, status: a.status === 'offline' ? 'in_field' : a.status, lastSync: 'just now' } : a
        ),
      })),
    }),
    { name: 'isusupro-fs' }
  )
);

// ---------------- ACCOUNTANT ----------------
/** One balanced journal: a single amount split across a debit and a credit account. */
export interface JournalPostInput {
  reference?: string;
  narration: string;
  amount: number;
  debitAccountCode: string;
  debitAccountName: string;
  creditAccountCode: string;
  creditAccountName: string;
}

/** Result of a manual post/reversal — the UI toasts from this so the message
 * reflects what actually happened (server books vs demo fallback). */
export interface JournalOpResult {
  ok: boolean;
  mode: 'server' | 'demo';
  reference?: string;
  error?: string;
}

/** Today as YYYY-MM-DD (demo rows were hard-dated 2026-10-25 before). */
const ledgerToday = () => new Date().toISOString().slice(0, 10);

/** Split a server account line "1020 MTN MoMo Float" into code + name. */
function splitAccount(account: string): { code: string; name: string } {
  const m = /^(\S+)\s+(.+)$/.exec(account.trim());
  if (m && /^\d+$/.test(m[1])) return { code: m[1], name: m[2] };
  return { code: '', name: account.trim() };
}

/** Map a server journal entry to client ledger rows — one row per line.
 * `reversedRefs` carries the references a server reversal entry covers. */
function serverEntryToRows(entry: ServerJournalEntry, reversedRefs: Set<string>): LedgerEntry[] {
  const status: LedgerEntry['status'] = reversedRefs.has(entry.entryNo) ? 'reversed' : 'posted';
  return entry.lines.map((l, i) => {
    const { code, name } = splitAccount(l.account);
    return {
      id: `srv-${entry.id}-${i}`,
      date: entry.date.slice(0, 10),
      reference: entry.entryNo,
      accountCode: code,
      accountName: name,
      debit: l.debit ?? 0,
      credit: l.credit ?? 0,
      narration: l.memo || entry.memo,
      postedBy: entry.postedBy,
      status,
    };
  });
}

/** Next JV-#### for manual journals: highest seeded/posted journal number + 1. */
function nextJournalReference(ledger: LedgerEntry[]): string {
  const nums = ledger
    .map((l) => /^JV-(\d+)$/.exec(l.reference))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => Number(m[1]));
  return `JV-${(nums.length > 0 ? Math.max(...nums) : 1043) + 1}`;
}

interface AccountantState {
  user: User;
  activePage: string;
  ledger: LedgerEntry[];
  coa: ChartOfAccount[];
  statements: FinancialStatement[];
  reconciliations: BankReconciliation[];
  /** True once GET /journal has hydrated the server's books into the ledger. */
  serverSynced: boolean;
  setActivePage: (page: string) => void;
  /** Merge the logged-in staff persona into the store user (keeps other fields). */
  setUser: (patch: Partial<User>) => void;
  /** Pull the server's double-entry books (GET /journal) into the ledger.
   * Server rows replace the previous sync; demo rows the server doesn't
   * carry are kept for history. Returns false when the API is unreachable. */
  hydrateFromServer: () => Promise<boolean>;
  postEntry: (input: JournalPostInput) => Promise<JournalOpResult>;
  reverseEntry: (id: string) => Promise<JournalOpResult>;
  finalizeStatement: (id: string) => void;
  resolveUnmatched: (recId: string, description: string) => void;
}

export const useAccountantStore = create<AccountantState>()(
  persist(
    (set, get) => ({
      user: staffUser('accountant', 'Esi Nyarko', 'esi.nyarko@isusupro.com', '026 501 7743', 'Head Office, Accra'),
      activePage: 'dashboard',
      ledger: mockLedgerEntries,
      coa: mockChartOfAccounts,
      statements: mockStatements,
      reconciliations: mockReconciliations,
      serverSynced: false,
      setActivePage: (page) => set({ activePage: page }),
      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),
      hydrateFromServer: async () => {
        try {
          const entries = await apiFetch<ServerJournalEntry[]>('/api/v1/journal?limit=50');
          if (!Array.isArray(entries) || entries.length === 0) return false;
          // A server entry with source "reversal:JV-1004" marks JV-1004 reversed.
          const reversedRefs = new Set(
            entries
              .filter((e) => e.source?.startsWith('reversal:'))
              .map((e) => (e.source ?? '').slice('reversal:'.length)),
          );
          const rows = entries.flatMap((e) => serverEntryToRows(e, reversedRefs));
          const serverRefs = new Set(rows.map((r) => r.reference));
          set((s) => ({
            ledger: [
              ...rows,
              ...s.ledger.filter((r) => !r.id.startsWith('srv-') && !serverRefs.has(r.reference)),
            ],
            serverSynced: true,
          }));
          return true;
        } catch {
          return false; // offline / no session — the demo ledger stays
        }
      },
      // Server-first manual post: balance is enforced server-side and the post
      // lands in the audit trail with the accountant's JWT-resolved identity.
      // 404/network (demo mode) → local double-entry post below.
      postEntry: async (input) => {
        const narration = input.narration.trim() || 'Manual journal entry';
        const requestedRef = input.reference?.trim();
        try {
          const entry = await apiFetch<ServerJournalEntry>('/api/v1/journal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              memo: narration,
              lines: [
                { account: `${input.debitAccountCode} ${input.debitAccountName}`.trim(), debit: input.amount, credit: 0 },
                { account: `${input.creditAccountCode} ${input.creditAccountName}`.trim(), debit: 0, credit: input.amount },
              ],
            }),
          });
          const rows = serverEntryToRows(entry, new Set());
          set((s) => ({
            ledger: [...rows, ...s.ledger],
            coa: s.coa.map((acc) => {
              if (acc.code === input.debitAccountCode) return { ...acc, balance: acc.balance + input.amount };
              if (acc.code === input.creditAccountCode) return { ...acc, balance: acc.balance - input.amount };
              return acc;
            }),
          }));
          return { ok: true, mode: 'server', reference: entry.entryNo };
        } catch (err) {
          const status = (err as { status?: number }).status;
          if (process.env.NODE_ENV === "production" || (status && status !== 404)) {
            // The server saw and refused the post (unbalanced/validation/role) —
            // never fake a balanced-looking entry locally in that case.
            return { ok: false, mode: 'server', error: (err as Error).message || 'The server rejected this journal entry.' };
          }
        }
        // Demo fallback: one journal (shared reference) -> one debit row + one credit row,
        // plus matching CoA balance deltas so the ledger and CoA stay in step.
        const reference = requestedRef || nextJournalReference(get().ledger);
        const stamp = Date.now();
        const today = ledgerToday();
        set((s) => {
          const debitRow: LedgerEntry = {
            id: `le-${stamp}-dr`, date: today, reference,
            accountCode: input.debitAccountCode, accountName: input.debitAccountName,
            debit: input.amount, credit: 0,
            narration, postedBy: s.user.name, status: 'posted',
          };
          const creditRow: LedgerEntry = {
            id: `le-${stamp}-cr`, date: today, reference,
            accountCode: input.creditAccountCode, accountName: input.creditAccountName,
            debit: 0, credit: input.amount,
            narration, postedBy: s.user.name, status: 'posted',
          };
          return {
            ledger: [debitRow, creditRow, ...s.ledger],
            coa: s.coa.map((acc) => {
              if (acc.code === input.debitAccountCode) return { ...acc, balance: acc.balance + input.amount };
              if (acc.code === input.creditAccountCode) return { ...acc, balance: acc.balance - input.amount };
              return acc;
            }),
          };
        });
        return { ok: true, mode: 'demo', reference };
      },
      // Server-first reversal: the books stay append-only — the server posts a
      // mirrored entry and the local rows are marked 'reversed' for display.
      // Demo rows the server doesn't know (404) reverse locally as before.
      reverseEntry: async (id) => {
        const target = get().ledger.find((l) => l.id === id);
        if (!target) return { ok: false, mode: 'demo', error: 'Entry not found.' };
        if (target.status !== 'posted') return { ok: false, mode: 'demo', error: 'Only posted entries can be reversed.' };
        try {
          const rev = await apiFetch<ServerJournalEntry>(
            `/api/v1/journal/${encodeURIComponent(target.reference)}/reverse`,
            { method: 'POST' },
          );
          const rows = serverEntryToRows(rev, new Set());
          set((s) => ({
            ledger: [
              ...rows,
              ...s.ledger.map((l) => (l.reference === target.reference ? { ...l, status: 'reversed' as const } : l)),
            ],
            coa: s.coa.map((acc) => {
              const mirror = rows.find((m) => m.accountCode === acc.code);
              return mirror ? { ...acc, balance: acc.balance + mirror.debit - mirror.credit } : acc;
            }),
          }));
          return { ok: true, mode: 'server', reference: rev.entryNo };
        } catch (err) {
          const status = (err as { status?: number }).status;
          if (process.env.NODE_ENV === "production" || (status && status !== 404)) {
            return { ok: false, mode: 'server', error: (err as Error).message || 'The server rejected this reversal.' };
          }
        }
        // Demo fallback: mirror every posted row of the journal (debit↔credit) under a
        // `<ref>-REV` reference, mark the original rows 'reversed', and undo the CoA deltas.
        const stamp = Date.now();
        const today = ledgerToday();
        const revReference = `${target.reference}-REV`;
        set((s) => {
          const journal = s.ledger.filter((l) => l.reference === target.reference && l.status === 'posted');
          const mirrors: LedgerEntry[] = journal.map((l, i) => ({
            id: `le-${stamp}-rev${i + 1}`, date: today, reference: revReference,
            accountCode: l.accountCode, accountName: l.accountName,
            debit: l.credit, credit: l.debit,
            narration: `Reversal: ${l.narration}`,
            postedBy: s.user.name, status: 'posted',
          }));
          return {
            ledger: [
              ...mirrors,
              ...s.ledger.map((l) => (l.reference === target.reference ? { ...l, status: 'reversed' as const } : l)),
            ],
            coa: s.coa.map((acc) => {
              const mirror = mirrors.find((m) => m.accountCode === acc.code);
              return mirror ? { ...acc, balance: acc.balance + mirror.debit - mirror.credit } : acc;
            }),
          };
        });
        return { ok: true, mode: 'demo', reference: revReference };
      },
      finalizeStatement: (id) => set((s) => ({
        statements: s.statements.map((st) => (st.id === id ? { ...st, status: 'final' } : st)),
      })),
      resolveUnmatched: (recId, description) => set((s) => ({
        reconciliations: s.reconciliations.map((r) =>
          r.id === recId
            ? {
                ...r,
                unmatchedItems: r.unmatchedItems.filter((i) => i.description !== description),
                status: r.unmatchedItems.length <= 1 ? 'reconciled' : r.status,
              }
            : r
        ),
      })),
    }),
    { name: 'isusupro-acc' }
  )
);

// ---------------- COMPLIANCE OFFICER ----------------
interface ComplianceState {
  user: User;
  activePage: string;
  alerts: AMLAlert[];
  strs: STRReport[];
  bogReturns: BOGReturn[];
  /** Server-recorded audit trail (GET /audit) — empty until hydrated via the API. */
  auditTrail: ServerAuditEntry[];
  auditSynced: boolean;
  setActivePage: (page: string) => void;
  /** Merge the logged-in staff persona into the store user (keeps other fields). */
  setUser: (patch: Partial<User>) => void;
  /** Pull the append-only server audit trail — every money movement and
   * state change with the actor resolved from the verified JWT. */
  hydrateAudit: () => Promise<boolean>;
  updateAlertStatus: (id: string, status: AMLAlert['status']) => void;
  fileSTR: (data: { alertId: string; subjectName: string; suspiciousActivity: string; amountInvolved: number; filedWith: STRReport['filedWith'] }) => void;
  updateSTRStatus: (id: string, status: STRReport['status']) => void;
  updateReturnProgress: (id: string, completion: number) => void;
}

export const useComplianceStore = create<ComplianceState>()(
  persist(
    (set) => ({
      user: staffUser('compliance-officer', 'Nii Ampofo', 'nii.ampofo@isusupro.com', '027 640 2258', 'Head Office, Accra'),
      activePage: 'dashboard',
      alerts: mockAMLAlerts,
      strs: mockSTRs,
      bogReturns: mockBOGReturns,
      auditTrail: [],
      auditSynced: false,
      setActivePage: (page) => set({ activePage: page }),
      hydrateAudit: async () => {
        try {
          const rows = await apiFetch<ServerAuditEntry[]>('/api/v1/audit?limit=100');
          if (!Array.isArray(rows)) return false;
          set({ auditTrail: rows, auditSynced: true });
          return true;
        } catch {
          return false; // offline / no session — demo dashboards stay
        }
      },
      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),
      updateAlertStatus: (id, status) => set((s) => ({
        alerts: s.alerts.map((a) => (a.id === id ? { ...a, status, assignedTo: s.user.name } : a)),
      })),
      fileSTR: (data) => set((s) => ({
        strs: [
          {
            ...data,
            id: `str-${Date.now()}`,
            filedDate: '2026-10-25',
            status: 'filed',
            reference: `FIC/STR/2026/0${900 + s.strs.length + 1}`,
          },
          ...s.strs,
        ],
        alerts: s.alerts.map((a) => (a.id === data.alertId ? { ...a, status: 'closed_str_filed' } : a)),
      })),
      updateSTRStatus: (id, status) => set((s) => ({
        strs: s.strs.map((r) => (r.id === id ? { ...r, status } : r)),
      })),
      updateReturnProgress: (id, completion) => set((s) => ({
        bogReturns: s.bogReturns.map((r) =>
          r.id === id ? { ...r, completion, status: completion >= 100 ? 'submitted' : 'in_progress' } : r
        ),
      })),
    }),
    { name: 'isusupro-comp' }
  )
);
