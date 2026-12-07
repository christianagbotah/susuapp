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
      summary: 'The recorded double-entry journal and source reconciliation evidence.',
      screenshot: '/manual/accountant-ledger.jpg',
      overview: [
        'Every money event in iSusuPro lands here as a double-entry journal item — debit account, credit account, amount, narration, reference and status. Recorded entries retain their source and JV references.',
        'Direct manual posting and reversals are unavailable pending independently authorized source-linked corrections. Posted entries remain append-only.',
      ],
      actions: [
        { label: 'Load journal trial balance', description: 'Checks complete recorded journal arithmetic; balanced totals do not certify underlying source evidence.', variant: 'primary' },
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
      id: 'settings', title: 'Settings',
      summary: 'Recorded account profile, active sessions and local appearance.',
      overview: ['Load the read-only recorded profile and active sessions for the signed-in staff account. Role labels are not confirmation that every workflow is authorized.', 'Profile edits, PIN changes, notifications, biometric authentication, multi-factor enrollment, automatic payout settings and target changes are unavailable from this page.'],
      actions: [
        {label:'Load account profile',description:'Retrieve the recorded account details from the authentication server.',variant:'outline'},
        {label:'Load active sessions',description:'Retrieve active sessions belonging to this account.',variant:'outline'},
        {label:'Revoke session',description:'Confirm revocation of another session and refresh the list.',variant:'outline'},
        {label:'Toggle appearance',description:'Switch the local light or dark appearance.',variant:'outline'},
      ],
    },
  ],
};

/** Compliance Officer Portal chapter. */
export const complianceGroup: ManualGroup = {
  id: 'compliance-officer', title: 'Compliance Portal',
  subtitle: 'Recorded operational evidence and illustrative regulatory workspaces',
  pages: [
    {
      id: 'dashboard', title: 'Dashboard',
      summary: 'Recorded operational review history, loan monitoring and recent server audit records.',
      overview: ['The dashboard retrieves recorded counts across collections, teller comparisons, physical custody, opening balances, statement comparisons, period closures and chart reviews.', 'These counts include historical records; they are not an unresolved AML queue, verified KYC results, regulatory submissions or certified accounts. Zero records do not prove control effectiveness. Recent audit records are bounded snapshots, not a complete trail.'],
      actions: [
        {label:'Load control review evidence',description:'Retrieves the current recorded status counts without substituting examples or transmitting confidential cases to an AI service.',variant:'outline'},
        {label:'Refresh audit records',description:'Refreshes the recent server-recorded audit snapshot. Raw detail is restricted.',variant:'outline'},
        {label:'Load portfolio monitoring',description:'Loads contractual loan monitoring evidence, not an approved impairment or write-off decision.',variant:'outline'},
      ],
      tips:['Regulatory workflow readiness remains unverified. Do not infer filing or acceptance from recorded operational reviews.'],
    },
    {
      id:'aml-alerts',title:'AML Alerts',summary:'Illustrative AML examples only.',
      overview:['Sample alerts demonstrate the intended interface. They are not generated by a verified monitoring or screening service. No real case investigation, decision, escalation or STR submission is available.'],
      actions:[{label:'Review',description:'View an illustrative case without submitting a decision.',variant:'ghost'}],
      tips:['Do not enter real customer data. Actual AML policies and reporting require qualified independent review.'],
    },
    {
      id:'str-reports',title:'STR Register',summary:'Illustrative report examples, not actual filings.',
      overview:['Example report statuses and references are synthetic. No FIC submission, acknowledgement or regulatory evidence is established by this page.'],
    },
    {
      id:'bog-returns',title:'BoG Returns',summary:'Illustrative return examples and calendar, not verified obligations.',
      overview:['The sample return types, dates and completion figures are not an approved regulatory calendar. No submission, acknowledgement or external synchronization is enabled. Confirm actual obligations with qualified compliance reviewers.'],
    },
    {
      id: 'settings', title: 'Settings',
      summary: 'Recorded account profile, active sessions and local appearance.',
      overview: ['Load the read-only recorded profile and active sessions for the signed-in staff account. Role labels are not confirmation that every workflow is authorized.', 'Profile edits, PIN changes, notifications, biometric authentication, multi-factor enrollment, automatic payout settings and target changes are unavailable from this page.'],
      actions: [
        {label:'Load account profile',description:'Retrieve the recorded account details from the authentication server.',variant:'outline'},
        {label:'Load active sessions',description:'Retrieve active sessions belonging to this account.',variant:'outline'},
        {label:'Revoke session',description:'Confirm revocation of another session and refresh the list.',variant:'outline'},
        {label:'Toggle appearance',description:'Switch the local light or dark appearance.',variant:'outline'},
      ],
    },
  ],
};
