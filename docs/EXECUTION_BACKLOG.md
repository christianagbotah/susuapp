# iSusuPro Execution Backlog

Last reconciled: 2026-12-04 UTC
Canonical repository: https://github.com/christianagbotah/susuapp
Production/demo hostname: https://isusupro.lightworldtech.com/
Commercial origin hostname: https://isusu-origin.lightworldtech.com/

## Operating rules
- Execute in dependency order and complete vertical slices; do not mark work complete without test/deployment evidence.
- GitHub is the source of truth. Keep builds and CI artifacts off the shared VPS where possible.
- Never run destructive migrations, reseeds, data resets, or payment actions against live institutions.
- Do not deploy an unaccepted schema or financial workflow to production. Use disposable PostgreSQL CI/QA databases first.
- Keep demo/simulation status explicit. Do not represent simulated MoMo rails or regulatory returns as live.
- Preserve existing production data and rollback paths. Deploy only immutable, verified release artifacts.
- Record each task's commit, test run, migration result, and runtime verification.

## Current verified baseline
- Latest known repository commit: 3d1399d36ca7b5e4afbd03d65d919a161f41381e (2026-12-03).
- Prior commits in the current development sequence include 5b3676e, 51e66a9, 066e2c7, 2edd24a, 833ef07.
- PostgreSQL migrations 001–013 previously passed in isolated acceptance; the latest payroll accrual journal-evidence migration still needs actual hosted CI/QA SQL acceptance.
- Payroll accrual history is read-only in the user interface; settlement and live payment are not implemented.
- Hosted SQLite acceptance and focused payroll/history tests were reported; do not treat them as PostgreSQL production acceptance.
- The VPS has an older preview release at /opt/isusupro-preview; the public demo hostname responds HTTP 200. The commercial origin hostname currently responds HTTP 421 and needs SNI/vhost investigation.
- The shared VPS currently reports 73% disk use, 15 GiB RAM with 4.7 GiB available, and fully consumed 3 GiB swap. Avoid heavy builds and concurrent test workloads on it.

## P0 — Financial correctness and migration acceptance
- [ ] Run the full GitHub verification workflow on the latest commit and inspect every job/log; resolve failures.
- [ ] Apply migrations 001–014 to a disposable PostgreSQL database matching the deployed schema; run all migration regression scripts, especially payroll accrual journal linkage, mutation/delete/truncate denial, journal identity, and amount/classification checks.
- [ ] Run API financial integration suites against PostgreSQL, not SQLite; cover idempotency, concurrent requests, transaction rollback, journal balancing, loan disbursement, repayments, reversals, refunds, wallet liability reconciliation, and period close.
- [ ] Review payroll calculations and statutory obligations against current Ghana rules with an appropriately qualified reviewer; keep payment/settlement disabled until independently accepted.
- [ ] Add a documented reconciliation report for susu collections, wallet liabilities, bank/mobile-money clearing, loans, repayments, fees, payroll liabilities, and general ledger balances.

## P1 — Payments and regulated operations
- [ ] Implement Hubtel/Paystack/mobile-money adapters behind provider interfaces, with signed webhook verification, replay protection, idempotency, reconciliation, refund handling, and explicit sandbox/live separation.
- [ ] Complete KYC document lifecycle, reviewer permissions, immutable evidence, retention, consent, and audit coverage.
- [ ] Complete compliance workflows and source-backed Bank of Ghana reporting; remove demo figures from any live reporting path.
- [ ] Implement payroll statutory settlement only after the P0 review, with maker-checker, approved payment rails, reconciliation, and evidence.
- [ ] Add operational monitoring, alerting, incident runbooks, backup/restore drills, key rotation, rate limiting, and security review.

## P2 — SaaS institution lifecycle
- [ ] Complete SaaS admin portal and institution onboarding with verified identity, package, limits, and subscription state.
- [ ] Complete automated institution database provisioning, migration, isolation, tenant-aware authorization, and recovery.
- [ ] Complete Cloudflare DNS and HTTPS provisioning with conflict checks, retries, audit evidence, and tenant hostname lifecycle.
- [ ] Enforce package entitlements server-side across API and UI; implement subscription billing, renewals, grace periods, suspension, and reactivation.
- [ ] Complete device licensing/activation and offline-first synchronization with conflict resolution and audit-safe replay.
- [ ] Complete provisioning and activation end-to-end in an isolated tenant environment before any customer migration.

## P3 — Product delivery
- [ ] Verify Android release build/signing/install/upgrade and offline workflows on supported physical devices.
- [ ] Verify iOS build/signing and release workflow on macOS CI.
- [ ] Verify Windows/macOS/Linux desktop packaging, update/signature flow, and tenant configuration.
- [ ] Complete accessibility, responsive UX, localization, and user acceptance across all ten role portals.
- [ ] Publish release notes, operator runbooks, tenant admin guide, privacy/security documentation, and support procedures.

## Release gates
A release is eligible for a limited pilot only after: all P0 tests pass on PostgreSQL; tenant isolation and authorization tests pass; backups and restore are proven; payment integrations are clearly sandbox/live and independently verified; production configuration/secrets are validated; monitoring and rollback are tested; and an isolated pilot institution passes end-to-end acceptance. No blanket production-readiness claim before this evidence exists.
