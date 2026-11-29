import type { ManualGroup } from './types';

/** Accountant Portal chapter. */
export const accountantGroup: ManualGroup = {
  id: 'accountant',
  title: 'Accountant Portal',
  subtitle: 'Double-entry ledger, statements and reconciliation for accountants',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Financial pulse: income, cost-to-income, reconciliation health and the full ledger.',
      overview: [
        'The accountant dashboard summarises the books: net income (susu fees + interest) with month-on-month movement, cost-to-income ratio, and reconciliation health — book balance vs statement balance with the difference called out.',
        'The Reconciliation Health panel tells you instantly whether the unmatched items are growing, and Full Ledger is one tap away.',
      ],
      actions: [
        { label: 'Full Ledger', description: 'Jumps to the complete double-entry journal — every JV posted, in account order.', variant: 'default' },
        { label: 'Reconciliation Detail', description: 'Opens the reconciliation breakdown — book balance, statement balance, difference and the unmatched items behind it.', variant: 'ghost' },
      ],
      screenshot: '/manual/accountant-dashboard.jpg',
      tips: [
        'A growing "Difference" for more than two days means something is systematically wrong — investigate the unmatched items, not just the total.',
      ],
    },
    {
      id: 'ledger',
      title: 'Ledger',
      summary: 'The double-entry journal: post, review and reverse entries with JV references.',
      screenshot: '/manual/accountant-ledger.jpg',
      overview: [
        'Every money event in iSusuPro lands here as a double-entry journal item — debit account, credit account, amount, narration, reference and status. System-generated entries are marked Auto (JV-…); manual entries start as Draft.',
        'Post Journal Entry records a manual double entry; the system refuses an unbalanced entry (debits must equal credits). Posted entries are append-only — corrections are made by a reversal entry, never by editing history, so the audit trail stays intact.',
      ],
      actions: [
        { label: 'Post Journal Entry', description: 'Records a manual double entry: debit account (Dr), credit account (Cr), amount and narration. An entry that does not balance is rejected outright.', variant: 'primary' },
        { label: 'Journal Entry Detail', description: 'Opens one JV with its Dr/Cr lines, narration, reference, posting status and who posted it.', variant: 'ghost' },
        { label: 'Reversed', description: 'Marks entries cancelled by a later reversal entry (append-only) — the original stays visible so the history is honest.', variant: 'outline' },
      ],
      tips: [
        'Narration is for the auditor who never met you — write what the entry is for, in one plain sentence.',
      ],
    },
    {
      id: 'statements',
      title: 'Statements',
      summary: 'Trial balance and financial statements straight from the chart of accounts.',
      screenshot: '/manual/accountant-statements.jpg',
      overview: [
        'Statements build the live trial balance from the chart of accounts — every account with its debit or credit balance, and the net. Groups of accounts roll up into the statement sets: Assets, Liabilities, Equity, Revenue and Expenses.',
        'Choose the reporting period and open any account for its detail; totals (Total assets, Total liabilities, Total equity, Net income) verify the books balance.',
      ],
      actions: [
        { label: 'Reporting period', description: 'Sets the date window for the trial balance and statements — this month, quarter, or a custom range.', variant: 'outline' },
        { label: 'Statement Detail', description: 'Opens one statement set or account with its lines and totals, from the live ledger — no manual spreadsheet involved.', variant: 'ghost' },
      ],
    },
    {
      id: 'reconciliation',
      title: 'Reconcile',
      summary: 'Match the books against bank and MoMo statements; close the difference.',
      screenshot: '/manual/accountant-reconciliation.jpg',
      overview: [
        'Reconciliation compares your book balance against each external statement (bank accounts, MoMo settlement accounts). Statement balance, book balance and the difference are shown side by side.',
        'Work the unmatched items — outstanding deposits, unrecorded charges, timing differences — until the difference closes to zero, then close the reconciliation for the period.',
      ],
      actions: [
        { label: 'Close', description: 'Closes the period\'s reconciliation once every item is matched and the difference is zero. Closed periods lock; corrections go in the next period.', variant: 'primary' },
        { label: 'Unmatched items', description: 'The working list of differences to resolve — each shows the amount, the side it sits on and the likely reason.', variant: 'outline' },
      ],
      tips: [
        'Reconcile weekly, not monthly — small differences are traceable; month-old ones are archaeology.',
      ],
    },
    {
      id: 'settings',
      title: 'Settings',
      summary: 'Accountant profile, PIN and notification preferences.',
      screenshot: '/manual/accountant-settings.jpg',
      overview: [
        'Your accountant profile (name, phone, email, assigned branch), your 6-digit PIN, and which alerts you receive.',
      ],
      actions: [
        { label: 'Save Changes', description: 'Saves your profile and alert preferences.', variant: 'primary' },
        { label: 'Update PIN', description: 'Change your PIN with current + new + confirm.', variant: 'default' },
      ],
    },
  ],
};

/** Compliance Officer Portal chapter. */
export const complianceGroup: ManualGroup = {
  id: 'compliance-officer',
  title: 'Compliance Portal',
  subtitle: 'AML alerts, STR filings and Bank of Ghana returns for compliance officers',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Compliance pulse: open AML alerts, STR pipeline and BoG return deadlines.',
      overview: [
        'The compliance dashboard is the risk desk: open AML alerts with trigger rules, the STR register status, and BoG return completion against due dates.',
        'Each alert shows the customer, amount involved, suspicious pattern, risk level and who it is assigned to — triage the high-risk ones first. The AI triage brief on the dashboard proposes which alerts deserve attention today.',
      ],
      actions: [
        { label: 'AML Alert Detail', description: 'Opens one alert: trigger rule, amount involved, suspicious pattern, risk level, assignment and status.', variant: 'ghost' },
        { label: 'Open', description: 'Filters the alert list to open items — your working queue.', variant: 'outline' },
      ],
      screenshot: '/manual/compliance-officer-dashboard.jpg',
      tips: [
        'Alerts age badly — an AML alert untriaged after 48 hours is itself a finding at BoG inspection.',
      ],
    },
    {
      id: 'aml-alerts',
      title: 'AML Alerts',
      summary: 'Investigate anti-money-laundering alerts and file suspicious transactions.',
      screenshot: '/manual/compliance-officer-aml-alerts.jpg',
      overview: [
        'AML alerts are raised automatically by trigger rules — structuring just under reporting thresholds, rapid in-and-out movements, unusual patterns for the customer\'s profile. Each alert carries the customer, amount involved, suspicious pattern and risk level.',
        'Investigate the pattern, then either close the alert or escalate it by filing a Suspicious Transaction Report with the Financial Intelligence Centre. Everything is logged: who handled it, when, and what they decided.',
      ],
      actions: [
        { label: 'File Suspicious Transaction Report', description: 'Escalates the alert to an STR filing with the FIC — grounds for suspicion and the pattern are attached. The alert becomes part of the STR register.', variant: 'primary' },
        { label: 'Grounds for suspicion', description: 'Your written grounds for the filing — required, specific, and quoted on the report. Vague grounds weaken the filing.', variant: 'outline' },
      ],
      tips: [
        'Never tip off the customer that an STR was filed on them — this is itself an offence under the AML Act.',
      ],
    },
    {
      id: 'str-reports',
      title: 'STR Register',
      summary: 'The register of suspicious transaction reports: filed, linked records, status.',
      screenshot: '/manual/compliance-officer-str-reports.jpg',
      overview: [
        'Every STR filed with the Financial Intelligence Centre is kept in the register with the suspicion category, narrative, amount involved, reported date, filing status and the linked records behind it.',
        'The register is your evidence of compliance at inspection — every alert that became a filing, and every filing\'s outcome.',
      ],
      actions: [
        { label: 'STR / SAR Detail', description: 'Opens one report: category, narrative, amount, filed-with, reported date, status and the linked alert/transaction records.', variant: 'ghost' },
      ],
    },
    {
      id: 'bog-returns',
      title: 'BoG Returns',
      summary: 'Bank of Ghana NBFRI returns: completion, due dates and submission.',
      screenshot: '/manual/compliance-officer-bog-returns.jpg',
      overview: [
        'Non-Bank Financial Institution returns due to the Bank of Ghana are tracked here — return type, reporting period, due date, completion progress, status and preparer.',
        'Update completion as figures are gathered; submit before the due date. Notes capture anything the reviewer needs to know about a period.',
      ],
      actions: [
        { label: 'Update completion', description: 'Advances the return\'s completion progress and records status — Draft, In progress, Submitted. Due dates and late filings are flagged automatically.', variant: 'primary' },
        { label: 'BoG Return Detail', description: 'Opens the return: type, period, completion, prepared by and submission status.', variant: 'ghost' },
      ],
      tips: [
        'Late NBFRI filings carry penalties — the due-date column is your deadline list; work backwards from it.',
      ],
    },
    {
      id: 'settings',
      title: 'Settings',
      summary: 'Compliance officer profile, PIN and notification preferences.',
      screenshot: '/manual/compliance-officer-settings.jpg',
      overview: [
        'Your compliance officer profile (name, phone, email, assigned branch), your 6-digit PIN, and which alerts you receive.',
      ],
      actions: [
        { label: 'Save Changes', description: 'Saves your profile and alert preferences.', variant: 'primary' },
        { label: 'Update PIN', description: 'Change your PIN with current + new + confirm.', variant: 'default' },
      ],
    },
  ],
};
