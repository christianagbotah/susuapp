import type { ManualGroup } from './types';

/** Field Agent Portal chapter. */
export const agentGroup: ManualGroup = {
  id: 'agent',
  title: 'Field Agent Portal',
  subtitle: 'Daily collections, customers and commissions for field agents',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Your day at a glance: collection progress, customers assigned, on-time rate and recent commissions.',
      overview: [
        'The agent dashboard is your morning brief: today\'s collection progress (collected vs expected), customers assigned, your collection rate and on-time rate, customer retention, and how many new customers you have brought in.',
        'Your territory and agent code are shown with your rating, and the Recent Commissions card lists what you have earned, pending vs paid. Collection Progress cards explain plainly whether you are above or below your 90% target and whether retention is growing.',
      ],
      actions: [
        { label: 'Quick Actions', description: 'Shortcut cards into the things you do most: start a collection route, add a customer, or view commissions.', variant: 'default' },
        { label: 'Route Details', description: 'Expands your assigned collection route for today — the stop list with expected amounts and who has paid.', variant: 'outline' },
        { label: 'Commission Details', description: 'Opens a single commission earning with amount, type and pay date — your record of what you are owed.', variant: 'ghost' },
      ],
      screenshot: '/manual/agent-dashboard.jpg',
      tips: [
        'Hit 90%+ collection rate to keep your rating and commission tier.',
      ],
    },
    {
      id: 'collections',
      title: 'Collections',
      summary: 'Work your daily route stop-by-stop: record cash, mark absentees, close the route.',
      screenshot: '/manual/agent-collections.jpg',
      overview: [
        'Collections is the heart of the agent\'s day. Your active route lists every customer stop with the expected susu amount. At each stop you record the collected cash — or mark the customer absent with a required note.',
        'A route summary shows Total Expected, Total Collected and the gap, updating live as you work. Completed routes stay available with their full history, and every stop keeps a reference ID and visit notes.',
      ],
      actions: [
        { label: 'Record Collection', description: 'Logs the cash you collected at a stop: counted amount, payment status, and optional notes. The pot, your route totals and the treasurer\'s records all update instantly.', variant: 'primary' },
        { label: 'Mark as Absent', description: 'Records that the customer was not at the stop — a note explaining why is required (e.g. "Customer not at stall"). Repeat absentees are flagged to the supervisor.', variant: 'outline' },
        { label: 'Notes (required)', description: 'The explanation attached to an absent or short collection. Write something useful — supervisors read these during spot checks.', variant: 'ghost' },
        { label: 'Route Completion', description: 'Closes the day\'s route once every stop is collected or marked — showing the final totals that must match the cash in your float.', variant: 'default' },
      ],
      tips: [
        'Count cash twice before recording — the physical cash you carry must equal the app\'s route total at day end.',
        'Write a proper absence note; "not around" is not helpful at spot-check time.',
      ],
    },
    {
      id: 'customers',
      title: 'Customers',
      summary: 'Your customer book: profiles, KYC capture with Ghana Card, and who is fully verified.',
      screenshot: '/manual/agent-customers.jpg',
      overview: [
        'Every customer you serve has a profile here: phone, location, member-since, active susu groups and KYC level (Not Verified → Basic → Fully Verified). Search or filter to find anyone instantly.',
        'Opening a customer shows their full details and next of kin, and lets you capture their Ghana Card (front, back, selfie) for full verification — OCR reads the card and facial match scores the selfie.',
      ],
      actions: [
        { label: 'Add Customer', description: 'Registers a new customer: name, phone, location, region, next of kin. They start at Basic KYC; capture their Ghana Card to move them to Full.', variant: 'primary' },
        { label: 'KYC Verification', description: 'Capture the Ghana Card images, let OCR extract the details, review and confirm them. Facial match and a valid ID raise the customer\'s KYC level and transaction limits.', variant: 'default' },
        { label: 'Search by name or phone', description: 'Instantly filters your book as you type — find any customer in seconds, even on a long route.', variant: 'outline' },
      ],
      tips: [
        'Customers can only join susu groups after Basic KYC; full KYC unlocks bigger loan amounts.',
      ],
    },
    {
      id: 'commissions',
      title: 'Commissions',
      summary: 'What you have earned: every commission line, payout schedule and pay dates.',
      screenshot: '/manual/agent-commissions.jpg',
      overview: [
        'Every cedi you earn appears here — daily collection commissions, new-customer bonuses, loan referrals — with type, date and status (Pending or Paid).',
        'The Payout Schedule shows when pending commissions are paid (e.g. Friday, Apr 25) and the payment method (MTN MoMo). Totals update as you earn.',
      ],
      actions: [
        { label: 'Commission Details', description: 'Opens a single earning: the amount, what it was for, the reference ID and pay date — keep these as your record if a payout ever looks short.', variant: 'ghost' },
      ],
      tips: [
        'Commissions pay weekly to your MoMo — keep your number current in Settings.',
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

/** Group Treasurer Portal chapter. */
export const treasurerGroup: ManualGroup = {
  id: 'treasurer',
  title: 'Group Treasurer Portal',
  subtitle: 'Susu group records, rounds, payouts and reconciliation for treasurers',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'All your groups at once: pools, current rounds, collections and pending payouts.',
      overview: [
        'The treasurer dashboard summarises every group you manage: pool value, current round, members paid vs pending, collection this round, and the next payout (who receives, which date, which method and number).',
        'Pending payouts need your action — they are highlighted so the recipient is never left waiting. Group cards show round progress so you can see at a glance which groups are on schedule.',
      ],
      actions: [
        { label: 'Payout Details', description: 'Opens a payout with the member, group, amount, method (MoMo number or bank) and date — confirm and release it from the Payouts page.', variant: 'outline' },
        { label: 'Group Details', description: 'Expands a group\'s full record: rounds, members, contribution frequency, pool value and round start date.', variant: 'ghost' },
      ],
      screenshot: '/manual/treasurer-dashboard.jpg',
      tips: [
        'Members paid vs pending is your morning checklist — chase the pending ones before the round closes.',
      ],
    },
    {
      id: 'groups',
      title: 'Groups',
      summary: 'Manage each susu group: rounds, contributions and collection summary.',
      screenshot: '/manual/treasurer-groups.jpg',
      overview: [
        'Every group has a card with its contribution amount, current round, total pool and the collection summary for the current round — who has contributed, who is pending, who is overdue.',
        'Round Management lets you advance a group to its next round once all contributions are in — the payout order rotates and the next recipient is announced to the members.',
      ],
      actions: [
        { label: 'Round Management', description: 'Close the completed round and start the next: the pot goes to the current recipient and the rotation moves on. All contributions must be settled first.', variant: 'primary' },
        { label: 'Contributions', description: 'The round\'s contribution list — mark members paid, send reminders to pending ones, and follow up on overdue members.', variant: 'default' },
      ],
      tips: [
        'Never advance a round with overdue members — recover the missing contributions first so the pot is complete.',
      ],
    },
    {
      id: 'payouts',
      title: 'Payouts',
      summary: 'Release susu pots to members by MoMo or bank, with receipts.',
      screenshot: '/manual/treasurer-payouts.jpg',
      overview: [
        'The payout queue lists every scheduled susu payout with member, group, round, amount, method and status (Pending, Completed). Confirming a release sends the money to the member\'s MoMo number or bank account.',
        'Every completed payout keeps a payment receipt you can open or share — proof of exactly what was paid to whom, when and by which method.',
      ],
      actions: [
        { label: 'Release / Confirm Payout', description: 'Sends the pot to the member\'s registered method (MTN/Telecel/AT MoMo or bank). The money moves as one transaction and the receipt is generated immediately.', variant: 'primary' },
        { label: 'Payment Receipt', description: 'Opens the payout receipt with reference, member, amount, method and date — share it with the member as proof of payment.', variant: 'ghost' },
      ],
      tips: [
        'Confirm the member\'s MoMo number on the payout before releasing — a wrong number cannot be recalled.',
      ],
    },
    {
      id: 'members',
      title: 'Members',
      summary: 'The member book: contribution history by group, who is overdue, who collected.',
      screenshot: '/manual/treasurer-members.jpg',
      overview: [
        'Every member across your groups with their contribution history: amounts, dates, status (New, Active, Overdue) and which agent collected each contribution.',
        'Filters narrow by group or status, and search finds any member by name, phone or group. Total contributed per member tells you instantly who your most reliable savers are.',
      ],
      actions: [
        { label: 'Filter by group / status', description: 'Narrow the book to one group, or show only Overdue members — your chase list for the day.', variant: 'outline' },
        { label: 'Contribution History by Group', description: 'Opens a member\'s full record — every contribution, the collecting agent and the running total contributed.', variant: 'ghost' },
      ],
      tips: [
        'The Overdue filter is your daily collection-reminder list — members appreciate the nudge before it becomes a problem.',
      ],
    },
    {
      id: 'reports',
      title: 'Reports',
      summary: 'Collection and payout reports per group, exportable for meetings and audit.',
      screenshot: '/manual/treasurer-reports.jpg',
      overview: [
        'Two report sets: Contributions (expected vs collected, collection rate, overdue members, by group and member) and Payouts (processed, totals paid out, method and reference).',
        'Set the report period, drill into any group\'s detail, and Export Reports for the monthly meeting, the branch or the auditor.',
      ],
      actions: [
        { label: 'Report Period', description: 'Choose the date window the tables and totals cover — this month, last month, or a custom range.', variant: 'outline' },
        { label: 'Export Reports', description: 'Downloads the collection and payout reports with references and totals — bring them to group meetings and audits.', variant: 'primary' },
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

/** Teller Portal chapter. */
export const tellerGroup: ManualGroup = {
  id: 'teller',
  title: 'Teller Portal',
  subtitle: 'Counter service, drawer counting, reconciliation and vault for tellers',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Your counter day: drawer integrity, business day status and cash movements.',
      overview: [
        'The teller dashboard opens with drawer integrity — whether your cash drawer balances against system totals — and the business day status, so you know before the queue starts whether yesterday closed clean.',
        'Cash transfers (to/from the vault or bank) are listed with direction, amount, status and who requested/approved them, plus today\'s totals.',
      ],
      actions: [
        { label: 'Quick Actions', description: 'Shortcuts to the counter screen, drawer count and vault requests — the three things you do every day.', variant: 'default' },
        { label: 'Cash Transfer Details', description: 'Opens a single vault/bank movement with reference, direction, approver and status timeline.', variant: 'ghost' },
      ],
      screenshot: '/manual/teller-dashboard.jpg',
      tips: [
        'Never open the day with an unexplained variance — resolve it first, then serve.',
      ],
    },
    {
      id: 'counter',
      title: 'Counter',
      summary: 'Serve walk-ins: deposits, withdrawals and repayments with instant receipts.',
      screenshot: '/manual/teller-counter.jpg',
      overview: [
        'The counter screen runs every walk-in transaction: look up the customer by phone or name, choose the service type (deposit, withdrawal, loan repayment, susu contribution), enter the amount and post.',
        'Fees and the total are calculated before posting, and a customer receipt is generated on completion — printed or shared by SMS/MoMo reference.',
      ],
      actions: [
        { label: 'Post Transaction', description: 'Commits the counter transaction after the amount, fee and total are confirmed. The customer\'s balance updates immediately and a receipt reference is issued.', variant: 'primary' },
        { label: 'Walk-in Transaction / Queue', description: 'Serves customers in queue order — each has a position, service type and status (Processing, Completed) so nobody is skipped.', variant: 'default' },
        { label: 'Customer Receipt', description: 'Opens the completed transaction receipt — amount, fee, total, timestamp and reference — to print or send to the customer.', variant: 'ghost' },
      ],
      tips: [
        'Count cash into the drawer before posting — the posted figure must match the physical cash at close.',
      ],
    },
    {
      id: 'reconciliation', title: 'Reconcile',
      summary: 'Compare recorded accepted agent intake with an independently observed count.',
      overview: ['Select a Ghana calendar day and load intake reconciliation. Only the supported accepted cash receipts and their linked journals form this comparison.', 'A submitted count requires independent branch-manager review. It does not certify the entire drawer, establish vault balances, authorize a transfer or close the accounting day.'],
      actions: [
        {label:'Load intake reconciliation',description:'Load recorded accepted receipts and current count evidence.',variant:'outline'},
        {label:'Submit count for review',description:'Submit the independently observed intake amount and note for branch-manager comparison.',variant:'primary'},
      ],
    },
    {
      id: 'vault', title: 'Vault',
      summary: 'Record physical custody observations and compare completed-day drawer evidence.',
      overview: ['Record actual opening and closing counts, vault counts or observed handoffs with unique custody document references. Branch-manager review compares observations; it is not transfer approval.', 'The daily drawer comparison uses matched opening and closing observations, accepted receipt evidence and matched handoffs. Missing or unresolved evidence withholds arithmetic. A match does not certify actual cash balances or settlement.'],
      actions: [
        {label:'Load custody evidence',description:'Retrieve recorded observations for the selected Ghana calendar day.',variant:'outline'},
        {label:'Save observed custody evidence',description:'Record a physical observation for independent review; do not initiate any movement.',variant:'primary'},
        {label:'Load drawer comparison',description:'Compare the supported recorded observations and intake evidence for a completed day.',variant:'outline'},
        {label:'Print',description:'Print the recorded comparison and any unresolved evidence gaps.',variant:'outline'},
        {label:'Download PDF',description:'Download a recorded evidence copy, not a certified financial document.',variant:'outline'},
      ],
      tips:['Bank settlement, cash transfer requests, authoritative vault balances and accounting adjustments are unavailable here.'],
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

/** Field Supervisor Portal chapter. */
export const fieldSupervisorGroup: ManualGroup = {
  id: 'field-supervisor',
  title: 'Field Supervisor Portal',
  subtitle: 'Agent supervision, routes, float and spot checks for field supervisors',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Live view of every agent: collections today, collection rate, float and pending KYC.',
      overview: [
        'Agent Live Status shows each agent\'s area, today\'s collections vs expected, their collection rate, float balance and the last time they synced — so you can spot a stalled route in seconds.',
        'Pending verify counts customers waiting on KYC verification, and Quick Actions take you straight to reassigning routes or logging a spot check.',
      ],
      actions: [
        { label: 'Quick Actions', description: 'Shortcuts to the three supervisor jobs: agents list, route reassignment and spot checks.', variant: 'default' },
        { label: 'Agent Live Status', description: 'The live board — tap any agent for their route, customers, float and sync status.', variant: 'outline' },
      ],
      screenshot: '/manual/field-supervisor-dashboard.jpg',
      tips: [
        'An agent whose Last sync is hours old on an active route may be out of coverage — call them before assuming a problem.',
      ],
    },
    {
      id: 'agents',
      title: 'Agents',
      summary: 'Your agent roster: performance, float, KYC queue and status.',
      screenshot: '/manual/field-supervisor-agents.jpg',
      overview: [
        'Every agent you supervise with their code, area, collection rate, customers, expected collections today and float balance. Status shows who is active, and Pending verify lists customers waiting on KYC review.',
        'Search by name, code or area to pull up any agent instantly.',
      ],
      actions: [
        { label: 'Agent Details', description: 'Opens one agent\'s full record: today\'s collections, performance history, float and pending verifications.', variant: 'ghost' },
        { label: 'Search agents', description: 'Filter the roster by name, code or area as you type.', variant: 'outline' },
      ],
      tips: [
        'Watch collection rate, not just totals — a big area with a poor rate needs coaching, not praise.',
      ],
    },
    {
      id: 'routes',
      title: 'Routes',
      summary: 'Assign and reassign collection routes when agents are absent or overloaded.',
      screenshot: '/manual/field-supervisor-routes.jpg',
      overview: [
        'Every collection route with its stops, expected amounts and status (pending, collected, missed). When an agent is absent or a route is overloaded, reassign it in two taps.',
        'Reassignment keeps the day\'s collections moving and the audit trail shows exactly who covered which stops.',
      ],
      actions: [
        { label: 'Reassign Route', description: 'Moves a route to another agent: choose the agent, confirm, and the stops appear in their app immediately.', variant: 'primary' },
        { label: 'Choose agent', description: 'The picker listing your agents and their current load, so you can balance work before confirming.', variant: 'default' },
      ],
    },
    {
      id: 'spot-checks',
      title: 'Spot Checks',
      summary: 'Surprise checks that physical cash matches the app — with a rating.',
      screenshot: '/manual/field-supervisor-spot-checks.jpg',
      overview: [
        'A spot check verifies an agent in the field: does the physical cash in hand equal the passbook plus app entries? Customers checked, receipts issued and cash matched are recorded, plus any issues found — one per line.',
        'Each check gets a rating (Excellent to Poor) and is timestamped with the agent and verifier. Spot checks are unannounced by design; the history keeps every result for patterns.',
      ],
      actions: [
        { label: 'Log Spot Check', description: 'Records the check: agent, date, customers checked, receipts issued, whether cash matched, and any issues found. Ratings go from Excellent to Poor.', variant: 'primary' },
        { label: 'Save Check', description: 'Commits the spot check with its rating — it becomes part of the agent\'s permanent record and shows in performance reviews.', variant: 'default' },
        { label: 'Issues found (one per line)', description: 'Free-text lines for discrepancies — "₵40 short in float", "two receipts not issued". Be specific; these drive follow-ups.', variant: 'outline' },
      ],
      tips: [
        'Vary when you spot-check — the value is in the surprise.',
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
