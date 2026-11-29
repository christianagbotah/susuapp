import type { ManualGroup } from './types';

/**
 * "Getting Started" — general documentation that applies to every user,
 * regardless of which of the 10 portals they log into.
 */
export const gettingStartedGroup: ManualGroup = {
  id: 'getting-started',
  title: 'Getting Started',
  subtitle: 'Basics for every iSusuPro user',
  pages: [
    {
      id: 'welcome',
      title: 'Welcome to iSusuPro',
      summary: 'What iSusuPro is, who it serves, and the 10 portals in one place.',
      screenshot: '/manual/login.jpg',
      overview: [
        'iSusuPro is a microfinance and susu savings platform built for Ghana. It digitises the traditional susu system — where market women, traders and workers contribute daily or weekly into a group pot and take turns receiving the full amount — and adds wallets, loans, bill payments, airtime, budgeting and compliance tools on top.',
        'Everyone in the business works in the same system through ten portals: Customer, Field Agent, Group Treasurer, Teller, Loan Officer, Field Supervisor, Branch Manager, Accountant, Compliance Officer and System Admin. Each staff role sees only what their job needs, so a teller never touches compliance reports and a field agent never sees payroll.',
        'All money values are in Ghana Cedis (₵). Mobile money providers MTN MoMo, Telecel Cash and AT Money are supported alongside bank transfers, so customers in the market can move money the way they already do every day.',
      ],
      tips: [
        'Your portal is chosen automatically when you sign in — just enter your phone number and PIN.',
        'The Help & Manual page (bottom of your sidebar) documents every page of every portal, and the AI Guide button in the header explains the page you are currently on.',
      ],
    },
    {
      id: 'signing-in',
      title: 'Signing In & Your PIN',
      summary: 'Phone number + 6-digit PIN, biometric unlock, and what to do if you forget.',
      screenshot: '/manual/login.jpg',
      overview: [
        'You sign in with the phone number registered to your account and a 6-digit PIN. On the login screen you can also pick one of the demo accounts to explore a portal before using your own credentials.',
        'Customers and agents can enable biometric login (fingerprint or face) from their Settings page, so daily sign-in is one touch. Staff accounts sign in with the same phone + PIN and always land on their staff dashboard.',
      ],
      actions: [
        { label: 'Phone number', description: 'Enter the number registered to your account, e.g. 024 123 4567. It becomes your login ID everywhere in iSusuPro.', variant: 'outline' },
        { label: 'PIN keypad', description: 'Tap your 6-digit PIN using the on-screen keypad — the digits never appear on screen. Three wrong attempts lock the account until an admin resets it.', variant: 'default' },
        { label: 'Demo account cards', description: 'One-tap login for each of the eleven demo personas (one per portal). Handy for exploring what another role sees — all demo PINs are 123456.', variant: 'ghost' },
        { label: 'Biometric', description: 'If you enabled biometric login in Settings, this unlocks the app with your fingerprint or face instead of typing the PIN.', variant: 'outline' },
      ],
      tips: [
        'Never share your PIN — iSusuPro staff will never ask for it.',
        'Forgot your PIN? Ask your branch staff or admin to reset it; you will set a new one on next sign-in.',
      ],
      faqs: [
        { q: 'Why is my account locked?', a: 'Three wrong PIN attempts lock the account for security. An admin or branch staff member can unlock it after verifying your identity.' },
      ],
    },
    {
      id: 'susu-basics',
      title: 'Susu Basics — Groups, Rounds & Payouts',
      summary: 'How the susu pot works: contributions, rounds, position and payout day.',
      screenshot: '/manual/customer-susu.jpg',
      overview: [
        'A susu group is a circle of members (typically 10–30 market traders or workers) who each contribute a fixed amount on a schedule — daily, weekly or monthly. The combined money is the "pot". Every contribution cycle, one member receives the whole pot: that event is a payout, and a complete turn of all members is a set of rounds.',
        'The order of payouts is the contribution position list. iSusuPro tracks each member\'s position, how much of the current round has been collected, who the next recipient is, and when their payout day falls. Treasurers manage groups day to day; customers can watch their own groups, contributions and upcoming payout from the Susu page.',
        'Missing contributions delay the whole group, so the app highlights overdue members in red and lets treasurers chase them from the Members page.',
      ],
      tips: [
        'Your payout date is fixed by your position — check "Next Payout" on your Susu page to plan ahead.',
        'Susu savings can back a susu-backed loan at a lower rate than an ordinary personal loan.',
      ],
    },
    {
      id: 'wallet-and-momo',
      title: 'Your Wallet & Mobile Money',
      summary: 'Deposits, withdrawals, providers, fees and processing times.',
      screenshot: '/manual/customer-wallet.jpg',
      overview: [
        'Your iSusuPro wallet is the account money moves through — loan disbursements land here, susu payouts arrive here, and you spend from it to transfer, buy airtime or pay bills. You can hold several wallets (e.g. a main MoMo wallet) and mark one as default.',
        'Deposits come in by mobile money (MTN MoMo, Telecel Cash, AT Money) or bank transfer; withdrawals go back out the same way. Fees are shown before you confirm: e.g. Paystack 1.5% or Hubtel 1% + ₵0.50 per deposit, and withdrawals to MoMo are free.',
        'Every wallet movement keeps a reference (e.g. ISP-XXXX) you can quote to support, and the full history is always visible under Wallet and in Transactions.',
      ],
      actions: [
        { label: 'Quick Deposit', description: 'Top up your wallet from mobile money or a bank card. Pick a preset amount or type your own, choose the target wallet and confirm — the fee and balance-after are shown before you pay.', variant: 'primary' },
        { label: 'Quick Withdraw', description: 'Move money from a wallet back to your MoMo number or bank account. Choose the source wallet, amount and destination; MoMo withdrawals carry no fee.', variant: 'default' },
      ],
      tips: [
        'Set a Quick Amount to avoid typing the same figure every day.',
        'If a deposit shows Pending for more than a few minutes, check Transactions before retrying — duplicates are hard to reverse.',
      ],
    },
    {
      id: 'loan-lifecycle',
      title: 'Loans from Start to Finish',
      summary: 'The full journey: apply → appraisal → approvals → disbursement → repayment.',
      screenshot: '/manual/customer-loans.jpg',
      overview: [
        'Small instant loans (e.g. ₵300–₵2,000) are auto-approved on the customer side: pick the amount and duration, see the full repayment schedule, and the money lands in your wallet immediately. Larger loans follow the full credit journey.',
        'The full journey has five stages. (1) APPLY — the customer submits purpose, amount, duration, disbursement method and an optional guarantor. (2) APPRAISAL — a Loan Officer scores the application using the 5C method (Character, Capacity, Capital, Collateral, Conditions), helped by an AI-assisted appraisal. (3) APPROVALS — the application passes four loan-officer checkpoints, then the 5C committee, then the Branch Manager for high value, and finally admin sign-off. (4) DISBURSEMENT — once approved, funds are released to the customer\'s wallet or MoMo in a single atomic transaction. (5) REPAYMENT — the customer pays daily or monthly per the schedule; officers follow up on arrears from their Portfolio page.',
        'You can watch your own applications move through these stages on the customer Loans page — the status (Pending, Approved, Active, Rejected, Repaid) updates in real time, and a rejection always shows the reason.',
      ],
      tips: [
        'A healthy susu contribution history and a good credit score raise your chances and lower your rate.',
        'Susu-backed loans use your susu savings as collateral and carry the lowest rates.',
      ],
      faqs: [
        { q: 'Why was my loan rejected?', a: 'The rejection reason is always shown on the loan — common ones are an existing active loan, insufficient repayment capacity in the appraisal, or missing guarantor details. Fix the reason and reapply.' },
        { q: 'Can I repay early?', a: 'Yes — open the loan and tap Pay. Early payments reduce the outstanding balance immediately and cut the total interest you pay.' },
      ],
    },
    {
      id: 'security',
      title: 'Security & Your Account',
      summary: 'PIN hygiene, passwords, 2FA, sessions and notification controls.',
      screenshot: '/manual/customer-settings.jpg',
      overview: [
        'Every money movement in iSusuPro is recorded in an append-only audit trail, and staff actions (approvals, journal entries, payouts) are logged with the actor and timestamp — nothing can be silently edited later.',
        'On your side: keep your PIN private, change it regularly from Settings, and enable Two-Factor Authentication where offered. Customers can manage notification channels (SMS, in-app, email) and alert types so they hear about every login and transaction.',
        'If you see anything you do not recognise — a transaction, a login, a device — raise it immediately with your branch staff or admin, and change your PIN from Settings → Update PIN.',
      ],
      actions: [
        { label: 'Update PIN / Password', description: 'In Settings, enter your current PIN or password, then choose a new one (minimum 4 digits for PINs). You stay signed in on other devices until they refresh.', variant: 'default' },
        { label: 'Two-Factor Authentication', description: 'Adds a second step at login (a code by SMS) so a stolen PIN alone is not enough. Recommended for treasurers, admins and anyone approving money.', variant: 'outline' },
        { label: 'Active Sessions', description: 'Admins can review and deactivate signed-in sessions for an account — used when a phone is lost or an account is compromised.', variant: 'ghost' },
      ],
    },
    {
      id: 'susu-ai-assistant',
      title: 'Susu AI — Your In-App Assistant',
      summary: 'The floating assistant that answers money questions in 6 Ghanaian languages, by voice.',
      screenshot: '/manual/customer-ai-assistant.jpg',
      overview: [
        'Susu AI is the green button floating at the bottom-right of every portal. It answers questions about your real balances, susu rounds, loans and spending — grounded in your live data, so the figures it quotes are yours.',
        'It speaks six languages — English, Twi, Ga, Ewe, Hausa and Ghanaian Pidgin — and supports voice: hold the mic to ask by speech and hear the answer read back. Staff portals get tailored briefings too (e.g. a teller\'s morning drawer summary or a compliance triage list).',
        'For "what does this button do?" questions, use the AI Guide button in the header instead — it explains the exact page you are on.',
      ],
      tips: [
        'Ask "How much have I saved this year?" or "When is my next susu payout?" — Susu AI reads your real figures.',
        'Tap the speaker icon on any reply to have it read aloud.',
      ],
    },
    {
      id: 'getting-help',
      title: 'Getting Help in the App',
      summary: 'Where to find the manual, search it, download the PDF, and use the AI Page Guide.',
      screenshot: '/manual/manual-page.jpg',
      overview: [
        'Two help surfaces are built into every portal. The Help & Manual page (bottom of the sidebar, or "More" on mobile) is the full documentation: Getting Started guides, a chapter for every portal, and a glossary. It opens focused on your own role, and you can switch to any other portal\'s chapter.',
        'Search the manual with the search bar at the top — it matches page titles, button labels, tips and FAQs, and shows the matching line for each result. The Download PDF button exports either the complete manual or just your own portal\'s chapter for offline reading and printing.',
        'The AI Guide button in the header (sparkles icon) is page-specific: it opens a panel that explains what the page you are on is about and walks through every button on it, and you can ask follow-up questions about that page.',
      ],
      actions: [
        { label: 'Help & Manual', description: 'Sidebar item at the bottom of every portal\'s menu. Opens the searchable manual, focused on your role by default.', variant: 'default' },
        { label: 'Search', description: 'Type any word — a button name like "Reconcile", a term like "STR", or "payout" — and jump straight to the manual page that covers it.', variant: 'outline' },
        { label: 'Download PDF', description: 'Exports the full manual (all ten portals) or only your portal\'s chapter as a PDF file you can keep offline, print, or share with a colleague.', variant: 'primary' },
        { label: 'AI Guide', description: 'Sparkles button in the top header. Explains the current page — overview, every button, tips — with screenshots, and answers follow-up questions.', variant: 'outline' },
      ],
    },
  ],
};

/** Glossary group — one page of Ghanaian finance terms used across the app. */
export const glossaryGroup: ManualGroup = {
  id: 'glossary',
  title: 'Glossary',
  subtitle: 'Ghanaian finance & platform terms',
  pages: [
    {
      id: 'terms',
      title: 'Glossary of Terms',
      summary: 'Plain-meaning definitions for susu, MoMo, BoG, STR, SSNIT, PAYE and other terms used in iSusuPro.',
      overview: [
        'These are the terms you will meet across iSusuPro, in plain Ghanaian English.',
      ],
      tips: [
        'Susu — the traditional rotating savings system: members contribute regularly and take turns receiving the whole pot.',
        'Round — one full turn of payouts in a susu group; a group of 12 members completes a round every 12 payouts.',
        'Pot / Pool — the combined contributions of a susu group at any moment.',
        'MoMo — mobile money, e.g. MTN MoMo, Telecel Cash, AT Money; the main way money moves in and out of wallets.',
        'Ghana Card — the national ID issued by the NIA; used for KYC verification with OCR and facial match.',
        'KYC — Know Your Customer; the identity checks (Basic, Full) that unlock higher transaction limits.',
        'Credit Score — a 0–100 rating of a customer\'s repayment reliability, built from susu history and loan repayments.',
        '5C Appraisal — the credit method used by loan officers: Character, Capacity, Capital, Collateral, Conditions.',
        'PAR 30 — Portfolio at Risk over 30 days; the share of loan value with payments overdue more than 30 days.',
        'STR — Suspicious Transaction Report filed with the Financial Intelligence Centre (FIC).',
        'AML — Anti-Money-Laundering; the alerting and investigation regime compliance officers run.',
        'BoG / NBFRI — Bank of Ghana and its Non-Bank Financial Institution returns, filed monthly and quarterly.',
        'SSNIT — the social security scheme; Tier 1 mandatory 13.5% employer + 5.5% employee, Tier 2 5% employer.',
        'PAYE — Pay-As-You-Earn income tax on salaries, filed with the GRA using TIN.',
        'TIN — Tax Identification Number issued by the Ghana Revenue Authority.',
        'Teller drawer — the cash a teller holds during the day; counted and reconciled against system totals at close.',
        'JV — Journal Voucher; the double-entry record accountants post to the ledger (ref JV-####).',
      ],
    },
  ],
};
