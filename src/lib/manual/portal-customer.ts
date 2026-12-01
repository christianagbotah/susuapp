import type { ManualGroup } from './types';

/** Customer Portal chapter — mirrors the customer sidebar order. */
export const customerGroup: ManualGroup = {
  id: 'customer',
  title: 'Customer Portal',
  subtitle: 'Savings, loans, wallet and daily money for customers',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Your money at a glance: wallet balance, susu activity, active loans and credit score.',
      overview: [
        'The Dashboard is your home screen. The top cards show your wallet balance, susu savings and active loans, plus your credit score (out of 100) with a plain explanation of what it means.',
        'Below, you see your susu groups and their current round, your next scheduled payout with its date and amount, your savings goals with progress bars, and your recent transactions. Financial Tips at the bottom are personalised suggestions from Susu AI.',
      ],
      actions: [
        { label: 'Quick action cards', description: 'Cards like Susu Savings, Active Loans and Credit Score are tappable shortcuts — tap Susu Savings to open your groups, or a loan card to open its repayment schedule.', variant: 'ghost' },
        { label: 'Upcoming Payout', description: 'Shows your next susu payout: group, amount and payout date. Tap to open the payout details with the full payment history.', variant: 'outline' },
        { label: 'Auto-Contribute', description: 'A toggle on your savings goals that contributes a fixed amount automatically every period, so you never miss a round.', variant: 'default' },
        { label: 'Financial Tips', description: 'Smart suggestions based on your real spending — e.g. where your money leaks and how to grow savings. Refreshes as your data changes.', variant: 'ghost' },
      ],
      screenshot: '/manual/customer-dashboard.jpg',
      tips: [
        'Everything on the dashboard is one tap deep — use it as your launchpad instead of hunting through menus.',
        'A credit score above 70 usually means instant loans up to ₵2,000 are auto-approved.',
      ],
    },
    {
      id: 'susu',
      title: 'Susu',
      summary: 'Your susu groups, rounds, contributions and savings goals in one place.',
      screenshot: '/manual/customer-susu.jpg',
      overview: [
        'The Susu page has two halves. "My Susu Groups" lists every group you belong to with its contribution frequency, total pool, current round and the next recipient. "Your Goals" tracks personal savings goals (e.g. Shop Rent Fund) with progress toward the target.',
        'Open any group to see its details — members, treasurer, branch, round progress bar and your next payout date. Each goal shows Saved vs Target with an On Track / Behind / Needs Attention status so you know instantly where you stand.',
      ],
      actions: [
        { label: 'Join a Susu Group', description: 'Browse open groups by name, frequency or pool size and request to join one. Your position in the payout order is assigned once the treasurer accepts.', variant: 'primary' },
        { label: 'Contribute', description: 'Pay your contribution for the current round straight from your wallet — choose the group, confirm the amount and the pot updates immediately.', variant: 'default' },
        { label: 'Auto Contribute', description: 'Sets a recurring contribution from your wallet every day/week/month, so you can never fall overdue by mistake.', variant: 'outline' },
        { label: 'Create savings goal', description: 'Start a personal goal: give it a name (e.g. "Shop Rent Fund"), a target amount and a deadline, then contribute toward it like a private susu.', variant: 'default' },
      ],
      tips: [
        'A "Needs Attention" goal means you have fallen behind pace — top it up before the deadline to stay On Track.',
        'Your susu savings count toward your credit score and can secure a low-rate susu-backed loan.',
      ],
      faqs: [
        { q: 'What happens if I miss a contribution?', a: 'Your status turns Overdue (red) and the treasurer is alerted. Pay from the Contribute button as soon as possible — repeated misses can affect your position and credit score.' },
      ],
    },
    {
      id: 'loans',
      title: 'Loans',
      summary: 'Apply for a loan, watch it move through approval, and repay on schedule.',
      screenshot: '/manual/customer-loans.jpg',
      overview: [
        'The Loans page lists every loan you have ever taken with status colour-coding — Pending, Approved/Active, Rejected or Repaid — plus totals for borrowed, outstanding and next payment.',
        'Loan Products are the shelves you shop from: Quick Susu Loan (instant, small), Business, Personal, Education, Emergency and Susu-backed loans, each with its own amount range, rate and term. Pick a product and the application dialog opens with the calculator ready.',
        'In the application you set the amount with the slider, choose the duration, add a purpose and an optional guarantor, and pick a disbursement method (MTN MoMo, Telecel Cash, AT Money, bank). A live repayment preview shows every instalment before you submit.',
      ],
      actions: [
        { label: 'Apply Now', description: 'Opens the application dialog for the chosen product, seeded with that product\'s minimum so the calculator and repayment preview are live from the first second.', variant: 'primary' },
        { label: 'Loan Calculator', description: 'Drag the amount slider and duration to see monthly payment, total interest and the full instalment-by-instalment repayment schedule update live before you commit.', variant: 'outline' },
        { label: 'Submit Application', description: 'Sends the application into the approval pipeline (auto-approved instantly for small instant loans, otherwise appraised by a loan officer). You will see the status move on your loan card.', variant: 'primary' },
        { label: 'Pay', description: 'Makes a repayment on an active loan: choose or type the amount, pick the payment method, and see the new balance immediately. Early payments reduce total interest.', variant: 'default' },
        { label: 'Boost Your Credit Score', description: 'Opens personalised steps to raise your score — on-time payments, susu history, completing KYC — which unlock bigger instant loans at lower rates.', variant: 'ghost' },
      ],
      faqs: [
        { q: 'Why does my application show Pending?', a: 'Larger loans go through appraisal and multi-level approvals (loan officer → 5C committee → branch manager → admin). This normally takes 1–3 working days; the status updates live on this page.' },
        { q: 'The Rejection Reason says "Duplicate active loan application" — what now?', a: 'You can only have one open application. Wait for the active one to be decided or repaid, then reapply.' },
      ],
    },
    {
      id: 'wallet',
      title: 'Wallet',
      summary: 'Sample wallet records and activity.',
      overview: [
        'The wallet page displays server-backed synthetic balances where available.',
        'External deposits and withdrawals are disabled. No provider fees, processing times or settlement claims are verified.',
      ],
    },
    {
      id: 'transfers',
      title: 'Transfer',
      summary: 'Registered internal wallet transfer review; external transfer remains disabled.',
      overview: [
        'Enter the intended customer phone and exact registered recipient name, then review the amount and both recipient fields. New requests require a server-side name match. There is no directory lookup.',
        'Only the original request may be reconciled after an uncertain response. Older requests without a name may recover an existing receipt but cannot create a new transfer. No external MoMo or bank settlement is enabled. The public preview remains restricted.',
      ],
      actions: [{label:'Review transfer',description:'Review the phone, expected registered name and amount before confirmation.',variant:'outline'},{label:'Reconcile same request',description:'Recover or retry only the original pending request. Contact authorized support if evidence cannot be reconciled.',variant:'outline'}],
    },
    {
      id: 'budgeting',
      title: 'Budget',
      summary: 'Create budgets, log expenses and see where your money actually goes.',
      screenshot: '/manual/customer-budgeting.jpg',
      overview: [
        'Budgeting has two sides: budgets (a pot of money allocated per category, e.g. Monthly Groceries ₵800) and expenses (every cedi you log against a category). Progress bars show Spent vs Allocated and warn when you go Over Budget.',
        'The analytics cards break your spending down by category, show your average daily spend, highest-spend day and top category — so by month-end you can see exactly where the money went and tighten next month\'s plan.',
      ],
      actions: [
        { label: 'Create New Budget', description: 'Name the budget, pick a category, set the allocated amount and the period (Daily/Weekly/Monthly). You can mark it recurring so it resets automatically each period.', variant: 'primary' },
        { label: 'Log New Expense', description: 'Record what you spent: amount, category, date, a description like "What did you spend on?" and an optional location. Feeds the spending charts instantly.', variant: 'default' },
        { label: 'Filter by category', description: 'Narrows the expense history and charts to a single category — e.g. everything spent on Transport this month.', variant: 'outline' },
      ],
      tips: [
        'Log expenses daily — a week of small unrecorded buys is where budgets silently die.',
        'An Over Budget bar means you have passed the allocation; either move money from another budget or stop spending in that category.',
      ],
    },
    {
      id: 'airtime',
      title: 'Airtime',
      summary: 'Illustrative airtime and data-bundle interface.',
      overview: [
        'This section demonstrates a potential airtime purchase flow.',
        'No real airtime or data bundle is delivered and no provider purchase is authorized.',
      ],
    },
    {
      id: 'bills',
      title: 'Bills',
      summary: 'Illustrative bill-payment interface.',
      overview: [
        'This section shows example biller categories and account details.',
        'No real bill payment, provider fee or prepaid token is confirmed. Do not enter real account information.',
      ],
    },
    {
      id: 'ussd',
      title: 'USSD — preview',
      summary: 'Illustrative USSD interface only.',
      overview: [
        'No live USSD short code has been verified or authorized for iSusuPro.',
        'Do not dial a code from a sample screenshot or enter real customer information; any simulator result is illustrative.',
      ],
    },
    {
      id: 'referrals',
      title: 'Refer',
      summary: 'Invite friends and earn ₵50 each — your code, your rewards, your history.',
      screenshot: '/manual/customer-referrals.jpg',
      overview: [
        'Your referral code earns you ₵50 when a friend signs up with it and completes their KYC — they earn ₵50 too. The page shows your code, total referrals, how many registered, pending rewards and total earned.',
        'Share the code one tap via WhatsApp or SMS, or copy it for anything else. Rewards move from Pending to Successful once the friend\'s account is verified; there is no cap on referrals.',
      ],
      actions: [
        { label: 'Copy Code', description: 'Copies your referral code to the clipboard — paste it anywhere: WhatsApp status, TikTok bio, market poster.', variant: 'default' },
        { label: 'Send via WhatsApp message', description: 'Opens WhatsApp with a ready-made invitation message containing your code — pick a contact and send.', variant: 'primary' },
        { label: 'Send via text message (SMS)', description: 'Opens your SMS app with the invitation pre-filled for contacts who are not on WhatsApp.', variant: 'outline' },
      ],
      tips: [
        'Rewards stay Pending until the friend completes verification — remind them to finish their Ghana Card KYC.',
        'Referral rewards land in your wallet and can be spent or withdrawn like any other money.',
      ],
    },
    {
      id: 'transactions', title: 'History',
      summary: 'Recent recorded transactions with filters, printable copies and CSV export.',
      overview: ['Load transaction records to retrieve up to 100 recent records for the authenticated customer. Older records may be omitted; the displayed snapshot is not a full statement.', 'Amounts are shown in exact pesewas converted to cedis. Recorded balance-after values are historical, not the current available wallet. A recorded transaction is not proof of external settlement.'],
      actions: [
        {label: 'Load transaction records', description: 'Fetches a fresh server snapshot. Unavailable data is never replaced by sample history.', variant: 'outline'},
        {label: 'Export loaded CSV', description: 'Exports only filtered, loaded records, with snapshot scope and exact amount fields.', variant: 'outline'},
        {label: 'View record', description: 'Displays the recorded reference, status, amount and historical balance. Print or download a recorded copy, not a settlement certificate.', variant: 'ghost'},
      ],
      tips: ['For a dispute, keep the recorded reference and contact authorized support. This page cannot file a dispute.'],
    },
    {
      id: 'settings', title: 'Settings',
      summary: 'Account profile preview, identity-verification readiness and recorded sessions.',
      overview: ['Profile and notification preferences contain preview controls; profile changes are not saved and delivery preferences are not verified. Identity verification is disabled; do not enter real identity details.', 'The Security tab retrieves genuine active account sessions with sign-in and expiry timestamps. Device, location and last activity are not verified.'],
      actions: [
        {label: 'Load active sessions', description: 'Loads the server-recorded active sessions belonging to the signed-in account.', variant: 'outline'},
        {label: 'Revoke session', description: 'Revokes a different session after confirmation and refreshes the recorded session list.', variant: 'outline'},
      ],
      tips: ['Use the existing sign-out action for the current session. PIN changes, MFA, biometric authentication and account deactivation are not available in this release.'],
    },
  ],
};
