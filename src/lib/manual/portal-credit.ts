import type { ManualGroup } from './types';

/** Branch Manager Portal chapter. */
export const branchManagerGroup: ManualGroup = {
  id: 'branch-manager',
  title: 'Branch Manager Portal',
  subtitle: 'Staff performance, high-value approvals and branch targets for branch managers',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Branch overview: staff performance, pending high-value approvals and target attainment.',
      overview: [
        'The branch manager dashboard shows how the whole branch is doing: staff performance scores, target attainment, and the approvals queue waiting on you.',
        'Pending Approvals lists high-value loans that have completed appraisal and loan-officer review, with the applicant, requested amount, product, risk grade and the loan officer\'s recommendation — everything you need to decide.',
      ],
      actions: [
        { label: 'Pending Approvals', description: 'The queue of high-value loans awaiting your sign-off. Each card shows amount, term, risk grade and the appraisal score behind it.', variant: 'outline' },
        { label: 'Staff Details', description: 'Opens a team member\'s profile and performance — scores, portfolio health and activity.', variant: 'ghost' },
        { label: 'Approval Preview', description: 'Previews the loan (monthly deduction, interest, term) exactly as it would be disbursed, before you approve.', variant: 'default' },
      ],
      screenshot: '/manual/branch-manager-dashboard.jpg',
      tips: [
        'Approvals older than 24 hours hold the whole pipeline — clear this queue twice a day.',
      ],
    },
    {
      id: 'staff',
      title: 'Staff',
      summary: 'Every branch employee: roles, portal permissions, performance and records.',
      screenshot: '/manual/branch-manager-staff.jpg',
      overview: [
        'The staff register lists every employee in the branch with their role, staff ID, joined date and performance score. Search by name, role or branch to find anyone.',
        'Each staff record shows which portal permissions they hold — so you always know who can approve what — and their performance trend for coaching conversations.',
      ],
      actions: [
        { label: 'Search staff', description: 'Filter the register by name, role or branch as you type.', variant: 'outline' },
        { label: 'Staff record & portal permissions', description: 'Opens one employee\'s record: role, permissions per portal, performance score and history.', variant: 'ghost' },
      ],
      tips: [
        'Portal permissions are the control on who can move money — review them whenever someone changes roles.',
      ],
    },
    {
      id: 'loan-approvals',
      title: 'Approvals',
      summary: 'Approve or reject high-value loans after appraisal and loan-officer review.',
      screenshot: '/manual/branch-manager-loan-approvals.jpg',
      overview: [
        'High-value loans that pass appraisal and loan-officer checkpoints land here for branch-manager sign-off. Each file shows the applicant, requested amount, purpose, term, risk grade and the AI-assisted appraisal summary with the loan officer\'s recommendation.',
        'Approve releases the loan to disbursement; Reject requires a written rejection reason that is shown to the applicant — be specific and fair.',
      ],
      actions: [
        { label: 'Approve', description: 'Signs off the loan — it moves to final admin check and disbursement, and the applicant is notified. Your name and decision are recorded in the audit trail.', variant: 'primary' },
        { label: 'Reject', description: 'Declines the loan. A written Rejection Reason is mandatory and is shown to the applicant, so make it actionable (e.g. "repayment capacity below required threshold").', variant: 'destructive' },
        { label: 'AI-assisted appraisal on file', description: 'The AI appraisal summary — score, strengths, risks and conditions — for context before you decide.', variant: 'ghost' },
      ],
      tips: [
        'Read the appraisal risks before the recommendation — the AI flags conditions the officer may have downplayed.',
      ],
    },
    {
      id: 'targets',
      title: 'Targets',
      summary: 'Set and track branch targets — collections, loans, MoMo value and attainment.',
      screenshot: '/manual/branch-manager-targets.jpg',
      overview: [
        'Branch targets are the numbers the branch is judged by: collection value, loan disbursement value, MoMo transaction value and counts, each with a period and deadline window.',
        'Attainment bars show achieved-to-date against each target, per owner or team, so you can see early in the month which numbers are in danger.',
      ],
      actions: [
        { label: 'Set Branch Target', description: 'Creates a target: metric (e.g. MoMo Collection Value), target value in cedis or count, period, owner (team or staff) and deadline window.', variant: 'primary' },
        { label: 'Target Details', description: 'Opens one target with its value, unit, owner, deadline and achieved-to-date progress.', variant: 'ghost' },
      ],
      tips: [
        'Set targets by period, not hope: last month\'s actual plus stretch is a better anchor than a round number.',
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

/** Loan Officer Portal chapter. */
export const loanOfficerGroup: ManualGroup = {
  id: 'loan-officer',
  title: 'Loan Officer Portal',
  subtitle: 'Pipeline, 5C appraisals and portfolio follow-up for loan officers',
  pages: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      summary: 'Your book: pipeline stages, portfolio health, arrears and quick actions.',
      overview: [
        'The loan officer dashboard summarises your book: applications at each pipeline stage, portfolio outstanding, arrears days, and borrowers needing follow-up.',
        'Quick Actions jump straight to the daily jobs — advance an application, start an appraisal, or log a follow-up on a loan in arrears.',
      ],
      actions: [
        { label: 'Quick Actions', description: 'Shortcuts into the pipeline, appraisals and portfolio pages where your day\'s work is.', variant: 'default' },
        { label: 'Borrower Details', description: 'Opens a borrower\'s record — outstanding, classification, last payment and product.', variant: 'ghost' },
      ],
      screenshot: '/manual/loan-officer-dashboard.jpg',
      tips: [
        'Clear Documents pending before noon — a stalled application loses the customer\'s attention.',
      ],
    },
    {
      id: 'pipeline',
      title: 'Pipeline',
      summary: 'Work applications stage by stage from New to Disbursed.',
      screenshot: '/manual/loan-officer-pipeline.jpg',
      overview: [
        'Every application moves through stages — New → Field visit → Appraisal → 5C committee → Branch manager → Admin → Disbursed (or Rejected). The pipeline board lists applications per stage with requested amount, term, product and purpose.',
        'Advance Application moves a file to its next stage once its conditions are met — field visit done, documents received, appraisal scored. Notes are optional but valuable for whoever handles it next.',
      ],
      actions: [
        { label: 'Advance Application', description: 'Moves the application to its next stage (e.g. New → Field visit). Optional notes carry the handover context; the move is logged in the audit trail.', variant: 'primary' },
        { label: 'Move to stage', description: 'The stage picker on an application — each stage has entry conditions shown before you confirm.', variant: 'default' },
        { label: 'Application Details', description: 'The full file: applicant, product, requested amount, purpose, daily savings rate, projected savings over term, and the current stage history.', variant: 'ghost' },
      ],
      tips: [
        'Daily savings rate is a strong honesty signal — a trader saving ₵40/day asking for ₵20,000 needs questioning.',
      ],
    },
    {
      id: 'appraisals',
      title: 'Appraisals',
      summary: 'Score applications with the 5C method, helped by an AI-assisted appraisal.',
      screenshot: '/manual/loan-officer-appraisals.jpg',
      overview: [
        'Appraisals awaiting you are listed with applicant, amount, purpose and tenor. The appraisal scores the 5Cs — Character, Capacity, Capital, Collateral, Conditions — using field-visit facts: business type and location, existing loans and outstanding amounts, field notes.',
        'The AI-assisted appraisal proposes a total score, a recommendation and a recommended amount. You stay the decision-maker: adjust, then Approve, Reduce amount, or Reject with reasons.',
      ],
      actions: [
        { label: 'Approve', description: 'Sends the application forward with your recommended amount — it proceeds to the committee and manager stages.', variant: 'primary' },
        { label: 'Reduce amount', description: 'Recommends approval at a lower amount than requested — used when capacity supports less. The recommended amount becomes the basis for approval.', variant: 'default' },
        { label: 'Reject', description: 'Declines with recorded reasons — existing outstanding too high, capacity insufficient, and so on.', variant: 'destructive' },
        { label: 'Field Notes', description: 'Your observations from the field visit — stock levels, footfall, premises. These feed the AI appraisal and are your evidence for the score.', variant: 'outline' },
      ],
      tips: [
        'Verify existing outstanding yourself — the AI sees the file, but only you saw the shop.',
      ],
    },
    {
      id: 'portfolio',
      title: 'Portfolio',
      summary: 'Every active loan you manage: outstanding, arrears days, PAR 30 and follow-ups.',
      screenshot: '/manual/loan-officer-portfolio.jpg',
      overview: [
        'Your portfolio lists every disbursed loan with outstanding, repaid-to-date, last payment and arrears days. Classification (Current / In arrears / Default) and the branch-level PAR 30 tell you where the risk sits.',
        'Loans that slip are your follow-up list: log every contact attempt so the record shows what was done and when.',
      ],
      actions: [
        { label: 'Log Follow-up', description: 'Records a contact attempt on a loan in arrears — date, channel, outcome. Follow-up history is what compliance and managers review when a loan goes bad.', variant: 'primary' },
        { label: 'Loan Details', description: 'The full loan record: reference, borrower, product, principal, outstanding, repayment progress and classification.', variant: 'ghost' },
      ],
      tips: [
        'A payment overdue 7 days is a phone call; 30 days is a field visit. PAR 30 is the number your branch is judged on.',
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
