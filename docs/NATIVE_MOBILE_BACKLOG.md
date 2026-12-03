# Native Android and iOS completion — owner-directed successor phase

## Execution order

Owner instruction, 2026-12-03: complete the current execution backlog first, then build and finish the native mobile applications. Preserve the existing commercial, SaaS, trial, financial-integrity and production acceptance priorities. Do not prematurely declare the web or mobile product complete, start competing heavy VPS builds, or use a WebView as a substitute for the independent native experience. Resume at the first unchecked item once prerequisite gates are verified; use the persistent execution checkpoint.

## M0 — Prerequisite release and contract baseline
- [ ] Finish outstanding existing product/central SaaS backlog: financial integrity, database migrations and recovery acceptance, dedicated tenant routing, verified payment, 15-day trial lifecycle, owner-only renewal, production identity/security and deployment.
- [ ] Establish approved role/permission and module/plan matrices from the actual server; include staff, administrators, accountants, branch supervisors, tellers, field agents, loan officers, auditors and customers where supported. No invented roles or unsupported financial operations.
- [ ] Inventory every web screen and API, including current and newly completed accounting and operational workflows. Record each mobile equivalent or documented, owner-approved platform exception. Keep matrix synchronized with server releases.
- [ ] Baseline independent React Native/Expo clients from verified source. Existing customer-only demo read paths and HTTP 402 lock must remain regression-tested. Older Capacitor builds are not proof of native parity.

## M1 — App foundations, access and SaaS
- [ ] Implement responsive native navigation, role-specific dashboards, accessible typography/forms, Ghana cedi amounts, consistent dates, loading/empty/error states and branded launch screens.
- [ ] Secure institution discovery and enrolment via server-verified identity, HTTPS tenant binding and signed configuration. No arbitrary host routing, cross-institution tokens, user-controlled service destinations or demo fallback for production accounts.
- [ ] Server-authenticated login, PIN/password recovery and change, device/session revocation, secure OS credential storage where appropriate, biometric local unlock only when authorized, background privacy protection, logout and expiry clearing.
- [ ] Integrate 15-day full-feature trial and package enforcement; exact expiry locks ordinary business access, authenticated owner can access secure subscription payment/renewal via approved route, verified payment restores same tenant. No client-side entitlement or financial authority.
- [ ] Validate backend compatibility, minimum app version, upgrade prompts, disabled/revoked users, tenant isolation, RBAC and action-level permissions.

## M2 — Member and customer workflows
- [ ] Complete customer dashboard, account profile, wallets, balances, savings/Susu accounts, contributions, group schedules and membership history.
- [ ] Loans: approved product eligibility, applications, document capture, schedules, repayment records and authorized payment workflow; no inferred balances or unapproved disbursement.
- [ ] Transaction history, receipts, account statements, print/share/download evidence, notifications and support.
- [ ] Connect verified MoMo and other approved provider flows through server APIs; idempotency, status recovery, exact amounts, receipts and reversal handling. Never trust client success callbacks.

## M3 — Staff, field agents and branch operations
- [ ] Customer onboarding and KYC evidence, authorized account creation, customer search and assigned portfolios.
- [ ] Staff and role-specific dashboards, branch selection and access boundaries; agent assignments and handover.
- [ ] Cash collection, savings deposits, withdrawals, Susu and loan collections through approved server posting paths; reconciliation, approvals, exception handling and receipts.
- [ ] Loan officer review, authorized approvals, disbursement and repayment workflows; enforce segregation of duties and audit trails.
- [ ] Teller cash drawer, collections reconciliation, end-of-day review, branch summaries and supervisor approval.
- [ ] Offline capture of pending records only where approved; encrypt local pending data, use durable idempotency keys, show pending/server-confirmed distinctions, reconcile conflicts, prevent duplicate postings. No offline settlement, disbursement, approval, balance mutation or final journal posting.

## M4 — Accounting, administration and reporting
- [ ] Native accounting dashboards and authorized chart of accounts, journal, ledger, trial balance, cash flow, financial statements, portfolio, cash intake and compliance evidence screens.
- [ ] Support current server-reviewed workflows, print/PDF/share/download copies and clear uncertified/historical scope; mobile cannot bypass approval, accounting integrity, opening balances or regulatory acceptance.
- [ ] Payroll, payslips, expense/approval flows, staff administration, multi-branch summaries, institution settings and audit logs per approved role/module matrix.
- [ ] Notification preferences, consent, server-verified SMS/email delivery and native push registration; no unapproved provider spending.
- [ ] Confirm feature parity against completed web backlog; record evidence for each screen, action, permission and data source.

## M5 — Acceptance, release and distribution
- [ ] Add deterministic unit/API contract, authorization, idempotency, concurrency, offline recovery and cross-tenant isolation tests. Cover expiration while logged in/backgrounded/offline, payment restoration, revoked licence, stale response and downgrade without data loss.
- [ ] Test Android and iOS on real devices/emulators: accessibility, responsive layouts, lifecycle, network loss, rotation, keyboard, receipt printing/sharing, privacy and secure session storage. Synthetic tenant fixtures only until authorized production acceptance.
- [ ] Use GitHub-hosted CI for build/typecheck/test/native artifacts, with reviewed source SHA, dependency/security checks, checksum and release provenance. No additional VPS build trees; runtime-only deployment and guarded retention.
- [ ] Produce release-signed Android APK/AAB and approved Apple-signed iOS builds, install/upgrade/rollback acceptance, store privacy disclosures and publication checks. Signing access and store accounts are explicit prerequisites; never expose signing material or publish unsigned QA artifacts as commercial installers.
- [ ] Publish verified compatible binaries and release notes/checksums on the official distribution centre after commercial release gates and owner authorization. Confirm live download links, institution selection, version compatibility and real-device UAT.
- [ ] Update operator/user guides, compatibility matrix, release manifest and execution backlog with exact evidence. Both native platforms are finished only when role-appropriate workflows, security, financial controls and release acceptance are verified; green build alone is insufficient.
