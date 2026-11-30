import type { ManualGroup } from './types';

/** System Admin Portal chapter — mirrors the admin sidebar order. */
export const adminGroup: ManualGroup = {
  id: 'admin',
  title: 'Admin Portal',
  subtitle: 'Users, loans, agents, payroll, statutory filings and platform settings',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'The admin console: branch performance, top agents, recent applications and quick actions.',
      overview: [
        'The admin console opens with the platform\'s vitals — total customers, agents, collections and susu groups — then branch performance (region, manager, location), top agents by collections, and the recent loan applications queue with quick actions.',
        'Every summary card drills down: branch details, agent profiles, loan application details with applicant, amount, rate and term. Monthly revenue overview tracks how the business is actually earning.',
      ],
      actions: [
        { label: 'Quick Actions', description: 'Shortcuts to the admin\'s daily jobs: pending loans, KYC verification queue and compliance reports.', variant: 'default' },
        { label: 'Recent Loan Applications', description: 'The latest applications with status and elapsed time — one tap opens the full file for final admin sign-off.', variant: 'outline' },
        { label: 'Top Agents by Collections', description: 'Agent leaderboard by collected value, rating and territory — your recognition and coaching list.', variant: 'ghost' },
      ],
      screenshot: '/manual/admin-dashboard.jpg',
      tips: [
        'The final admin approval is the last gate before money moves — check the full approval chain, not just the headline.',
      ],
    },
    {
      id: 'users',
      title: 'Users',
      summary: 'The user register: roles, KYC levels, status and role editing.',
      screenshot: '/manual/admin-users.jpg',
      overview: [
        'Every account on the platform is registered here — customers, agents, treasurers and admins — with role, branch, location, KYC level (none/basic/full) and status (Active, Suspended).',
        'The KYC Status Distribution shows how complete your identity coverage is. Search by name, email or phone; open any user for their full profile; edit their role when their job changes.',
      ],
      actions: [
        { label: 'Edit User Role', description: 'Changes a user\'s role (Customer, Agent, Treasurer, Admin) — this controls which portal they see at sign-in. Confirm before saving; the change applies on their next login.', variant: 'primary' },
        { label: 'Search by name, email, or phone', description: 'Instantly filters the register — find any account in seconds.', variant: 'outline' },
        { label: 'User Profile', description: 'Full details: joined date, branch, KYC level and status, plus their recent activity.', variant: 'ghost' },
      ],
      tips: [
        'A suspended user keeps their data but cannot sign in — use it for investigations instead of deletion.',
      ],
    },
    {
      id: 'loans',
      title: 'Loans',
      summary: 'Every loan on the platform: status pipeline, AI credit analysis, disbursement and repayments.',
      screenshot: '/manual/admin-loans.jpg',
      overview: [
        'The full loan book with statuses — Pending, Active, Repaid, Rejected — filterable and searchable by applicant. Each loan opens to the complete file: amount, rate, term, monthly payment, disbursement method and number, repayment progress, next payment and remaining balance.',
        'Susu AI credit analysis runs on every file: credit grade, score, confidence, strengths, risks and conditions to apply. Gateway rails show the disbursement channel (MoMo or bank) with its status — funds delivered, transfer in flight.',
        'This is also where the final admin approval releases funds: the money moves in one atomic transaction — wallet credit, transaction record, loan activation and journal entries all succeed or all fail.',
      ],
      actions: [
        { label: 'Approve / Disburse', description: 'The final sign-off: releases the approved amount through the chosen rail (MTN MoMo, Telecel Cash, AT Money, bank transfer) to the customer\'s account. The full chain is recorded atomically.', variant: 'primary' },
        { label: 'Reject', description: 'Declines the application. The rejection reason is mandatory and shown to the applicant.', variant: 'destructive' },
        { label: 'Search applicant', description: 'Finds any file by name, type, purpose or status before you act on it.', variant: 'outline' },
        { label: 'AI confidence', description: 'How confident Susu AI is in the credit grade — low-confidence files deserve a human second look even with a good score.', variant: 'ghost' },
      ],
      tips: [
        'Check "Risks" and "Conditions to apply" on the AI panel — they flag what the numbers alone do not show.',
      ],
    },
    {
      id: 'agents',
      title: 'Agents',
      summary: 'The agent network: territories, ratings, collections, commissions and status.',
      screenshot: '/manual/admin-agents.jpg',
      overview: [
        'Every field agent with their code, territory, branch, customer count, total collections, commission and rating. Status shows Active or Suspended.',
        'Agent profiles carry the full performance picture — last active, rating history, collection totals — used for territory planning and commission reviews.',
      ],
      actions: [
        { label: 'Agent Profile', description: 'Full agent details and performance metrics: collections by period, commissions earned, rating and customer list.', variant: 'ghost' },
        { label: 'Suspend / Activate', description: 'Suspends an agent\'s access (pending an investigation, for example) or restores it. Suspension stops collection routes immediately.', variant: 'destructive' },
      ],
    },
    {
      id: 'susu-groups',
      title: 'Susu',
      summary: 'All susu groups: pools, rounds, progress, treasurers and next payout recipients.',
      screenshot: '/manual/admin-susu-groups.jpg',
      overview: [
        'Every susu group on the platform with contribution amount and frequency, total pool, current round, round progress and start date. The branch, treasurer and member count are shown with each group.',
        'Group profiles show the full member list and the next payout recipient, so you always know who is due and whether the pool covers it.',
      ],
      actions: [
        { label: 'Search by name, branch or status', description: 'Filters the groups list instantly as you type.', variant: 'outline' },
        { label: 'Round Progress', description: 'Visual progress of the current round — members contributed vs remaining before the pot pays out.', variant: 'ghost' },
      ],
    },
    {
      id: 'payroll',
      title: 'Payroll',
      summary: 'Monthly payroll: gross to net per employee, PAYE, SSNIT and payslip approval.',
      screenshot: '/manual/admin-payroll.jpg',
      overview: [
        'Payroll lists every employee with basic salary, allowances (housing, transport, other), gross pay, deductions (PAYE, SSNIT employee share) and net pay, per period. Filter by period to open any month.',
        'The payroll summary totals gross, deductions and net for the period, and payslip generation issues each employee their slip. Employer contributions (SSNIT 13.5% + Tier 2 5%) are shown separately from employee deductions.',
      ],
      actions: [
        { label: 'Review and confirm payroll approval', description: 'Approves the period\'s payroll — every payslip is locked and issued. This is the step that commits the money.', variant: 'primary' },
        { label: 'Filter by Period', description: 'Selects the payroll month — the table, totals and payslips follow the selected period.', variant: 'outline' },
        { label: 'Employee Details', description: 'Opens the full earnings and deductions breakdown — basic, allowances, PAYE, SSNIT tiers, net — for one employee.', variant: 'ghost' },
      ],
      tips: [
        'Approve payroll before the pay date — approvals after the date show as late on statutory reports.',
      ],
    },
    {
      id: 'ssnit',
      title: 'SSNIT',
      summary: 'Social security contributions: Tier 1 and Tier 2 per employee, filings and receipts.',
      screenshot: '/manual/admin-ssnit.jpg',
      overview: [
        'SSNIT tracks every employee\'s social security: Tier 1 mandatory (employer 13.5% + employee 5.5%) and Tier 2 occupational pension (employer 5%), with the assessable income cap applied. Period totals and the grand total are calculated per filing period.',
        'Each filing records the period, filing date, payment method, receipt number and status. The monthly filing deadline and late-payment penalties are flagged so nothing slips.',
      ],
      actions: [
        { label: 'File / Confirm Payment', description: 'Records the SSNIT filing for the period with payment date, method and receipt number — Payment Confirmed closes the period.', variant: 'primary' },
        { label: 'SSNIT Contribution Details', description: 'Per-employee breakdown: basic salary, employer and employee shares, tier by tier, with the running total.', variant: 'ghost' },
      ],
      tips: [
        'SSNIT deadlines are the 14th of the following month — the penalty column is expensive; file early.',
      ],
    },
    {
      id: 'tax',
      title: 'Tax & GRA',
      summary: 'GRA filings: PAYE bands, annual tax estimates and tax payments register.',
      screenshot: '/manual/admin-tax.jpg',
      overview: [
        'The tax module covers GRA obligations: PAYE tax bands (the Ghana 2024 bands are built in), each employee\'s annual taxable income and PAYE, and the filings register with type, period, due date, amount, status and GRA receipt number.',
        'Statuses run Draft → Filed → Paid; overdue filings count down their days left and show any penalty. Totals track total tax and effective rates.',
      ],
      actions: [
        { label: 'File', description: 'Records a filing (PAYE, corporate, VAT) for a period with amount, due date and reference. Status moves to Filed; payment confirmation completes it.', variant: 'primary' },
        { label: 'All Statuses / All Types', description: 'Narrows the register — e.g. only Overdue PAYE filings, or only VAT.', variant: 'outline' },
        { label: 'Annual Taxable Income', description: 'The per-employee annual estimate behind the PAYE — check it after any salary change.', variant: 'ghost' },
      ],
    },
    {
      id: 'analytics',
      title: 'Analytics',
      summary: 'Platform performance: revenue trend, branch comparison, KYC completion, portfolio.',
      screenshot: '/manual/admin-analytics.jpg',
      overview: [
        'Analytics is the management view: revenue trend over time, daily collections, loan portfolio health, KYC completion across the customer base, and branch-by-branch comparison (customers per agent, groups, region).',
        'Branch Comparison surfaces which branches over- and under-perform; drill into any branch for its full metrics.',
      ],
      actions: [
        { label: 'Branch Details', description: 'Full performance metrics for one branch — collections, loans, customers and staff productivity.', variant: 'ghost' },
        { label: 'KYC Completion', description: 'How much of the customer base is fully verified — the number that gates loan limits and BoG reporting.', variant: 'outline' },
      ],
    },
    {
      id: 'kyc-verification',
      title: 'KYC Verification',
      summary: 'The identity queue: Ghana Card OCR, NIA check, facial match and system recommendation.',
      screenshot: '/manual/admin-kyc-verification.jpg',
      overview: [
        'Every KYC submission lands in this queue: applicant, date, ID number, OCR confidence, NIA verification, document validity, facial match score and the system recommendation (Approve / Reject with reason).',
        'Review the extracted data against the card images, check the facial match score, then approve or reject with a reason. Approved applicants move to Full KYC and unlock higher transaction limits.',
      ],
      actions: [
        { label: 'Approve', description: 'Confirms the identity — the applicant\'s KYC level moves to Full and their limits rise. The reviewer and date are recorded.', variant: 'primary' },
        { label: 'Reject', description: 'Declines the submission with a recorded rejection reason (blurry document, facial mismatch, invalid ID). The applicant can resubmit corrected documents.', variant: 'destructive' },
        { label: 'Search by name, phone, or ID number', description: 'Pulls any submission out of the queue instantly.', variant: 'outline' },
      ],
      tips: [
        'OCR confidence under ~85% usually means glare or blur on the card — ask for a re-shoot rather than guessing.',
      ],
    },
    {
      id: 'compliance',
      title: 'Compliance',
      summary: 'Compliance reports: suspicious activities, KYC completion, default rates and investigations.',
      screenshot: '/manual/admin-compliance.jpg',
      overview: [
        'The admin compliance view summarises suspicious activities, KYC completion rate, default rate against the 5% threshold, and open investigations with severity and assignment.',
        'Each report carries a description and status (Open, Investigating, Resolved, Escalated); investigation notes record what was found and what was done.',
      ],
      actions: [
        { label: 'Update', description: 'Changes a report\'s status and adds notes — the investigation history. Escalated items go to the compliance officers\' AML queue.', variant: 'primary' },
        { label: 'Add investigation notes', description: 'Records what you found and did — timestamped and attributed. These notes are read at BoG inspections.', variant: 'outline' },
      ],
    },
    {
      id: 'settings',
      title: 'Settings',
      summary: 'Company settings and payment and SMS integration readiness.',
      overview: [
        'The Payments tab lists the required Hubtel fields separately for collections and disbursements: API ID, API Key and the applicable merchant account number.',
        'The SMS & OTP tab lists the separate approved Sender ID, SMS Client ID and SMS Client Secret. Neither the payment nor SMS credentials should be entered in the public synthetic preview.',
        'Server provisioning status reports whether protected credential slots exist. This does not establish provider connectivity, permission, payment settlement or message delivery. All integrations remain disabled.',
        'Company and security settings include sample controls that still require commercial acceptance. The preview is not a production administration environment.',
      ],
      actions: [
        { label: 'Refresh provisioning status', description: 'Retrieves the count of protected slots from the server without displaying their values or contacting Hubtel.', variant: 'outline' },
        { label: 'Payments', description: 'View collection and disbursement requirements. Credential submission and activation are locked.', variant: 'default' },
        { label: 'SMS & OTP', description: 'View the three separate SMS configuration fields. Actual messages and OTP delivery are disabled.', variant: 'default' },
      ],
      tips: [
        'Never place API keys, secrets or live customer details in the synthetic preview, chat or public source code.',
        'Credential presence alone does not authorize a payment or message. Merchant entitlement, provider verification and secure administration must be completed first.',
      ],
    },
  ],
};
