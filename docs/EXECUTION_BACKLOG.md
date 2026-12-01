# iSusuPro execution backlog

Release policy: no real funds, live credentials or real customer identity data until all production gates pass. Keep public repo free of credentials and operational findings. Coordinate via review branches; never overwrite concurrent agent work.

## Active commercial execution sequence (updated 2026-11-30)

The original checkboxes below are broad requirements, not completed tasks. Use this dependency-ordered register to resume work; mark a commercial requirement complete only with end-to-end evidence. Independent native feature expansion stays deferred by owner instruction.

| Order | Workstream | Verified foundation / remaining acceptance |
| --- | --- | --- |
| 1 | QA deployment and recovery | Verified artifact deployment, additive migration and exact SQLite backup evidence; maintain release integrity and monitoring. |
| 2 | CI security | Compatible framework/API updates committed; remaining high advisories and tracked-history scan require acceptance. New separate commercial-security workflow must pass before commercial release. |
| 3 | PostgreSQL | Migrations, isolated restore, transfer and privilege drift tests passed; dedicated VPS database/role provisioning requires authorized administrator access. No shared cluster changes. |
| 4 | Administrator security | Revocable sessions and login throttling foundation; verified non-demo admin, durable account lifecycle, institutional/branch permissions and protected secrets still required. |
| 5 | Treasury / Hubtel | Correct credential schema and readiness UI deployed. Secure configuration, provider contract integration, independently verified settlement/refunds and merchant permissions remain unresolved; no live operations. |
| 6 | Accounting | Draft catalog/reviews, manual journal controls, comparison/review evidence; authoritative posting, opening balances, period locks, ledger reports and financial statements remain outstanding. |
| 7 | Lending | Exact quote and receipt-linked schedule, contractual aging; approved credit policy, affordability, early settlement, write-off and broader acceptance remain outstanding. |
| 8 | Savings / susu | Membership-linked synthetic contributions, cycle review and payout evidence; onboarding, individual savings, agent/teller custody, actual settlements and reconciliation remain outstanding. |
| 9 | Payroll | Draft effective-dated staff/tax/pension evidence, run review and proposed accrual; source-linked journal posting, statutory remittance, salary settlement and professional review outstanding. |
| 10 | KYC and compliance | Sample filing and acknowledgement actions retired; verified provider, consent, protected evidence, AML case management, regulator reporting/acceptance outstanding. |
| 11 | Commercial UAT | Verified staging credentials/database, recovery drills, security and accountant/compliance sign-off; do not expose real customers before completion. |
| 12 | Native mobile / desktop | Existing QA build evidence retained; independent full role parity, offline sync, device acceptance and signing explicitly deferred until core web/API financial acceptance. |

## P0 — financial safety and security
- [ ] Verify atomic ledger postings, wallet movements, contribution and payout flows, loan repayment, reversal, reconciliation and concurrent retries.
- [ ] Implement idempotency, membership and institution/branch isolation, maker-checker approval and strict actor permissions.
- [ ] Remove demo fallback from production authentication, financial operations and regulatory reports; fail closed on network errors.
- [ ] Require production secrets, secure session lifecycle, authentication throttles and audited role changes.
- [ ] Gate live integrations until authenticated, durable, reconciled and independently tested.
- [ ] Migrate domain persistence to PostgreSQL with reviewed migrations, backup/restore drills and recovery evidence.

## P1 — Ghana operational readiness
- [ ] Individual daily savings, rotating groups, field collections, receipts, teller balancing and arrears.
- [ ] Loan products, affordability, interest/fee disclosure, schedules, repayments and delinquency reports.
- [ ] Hubtel/Paystack/MoMo sandbox settlement, signed callbacks, duplicate protection and end-of-day reconciliation.
- [ ] Verified Ghana Card/KYC provider, consent, encrypted restricted identity storage, AML review and compliance exports.
- [ ] Confirm applicable Bank of Ghana and data protection obligations with qualified compliance reviewers.

## P1 — platform delivery
- [ ] CI: deterministic web/API build, type/lint, isolated financial integration tests, dependency/secret scanning.
- [ ] Deploy only verified runtime artifacts; separate staging credentials/database; TLS, private API listener, monitoring and rollback.
- [ ] Android and iOS Capacitor shells: verify endpoint, native permissions, accessibility, session protection and device tests.
- [ ] Build debug APK and signed Android release; iOS archive, provisioning and TestFlight; never label unsigned IPA installable.
- [ ] Tauri desktop build and platform-specific smoke tests.
- [ ] Field agent offline capture: pending receipts only, encrypted queue, server-authoritative idempotent sync.
- [ ] Replace native WebView-only flows with independently usable native screens where needed.

## Checkpoint
Baseline: 81cbc8353cbb65095b28d4f323cb114d589b0787. First hardening slice: transaction boundaries, production configuration and integration release gate. Initial domain suite: 38/38 checks passed. Web type-check and production build verified at 928b489, with both runtime packages generated. Native artifact generation and VPS preview verification remain pending. Do not release to real customers.

### 2026-11-29 verification checkpoint
- Release `6ca666d` passed web and domain verification (run 46300965411); checksum-verified runtime deployed on VPS loopback only. Synthetic fixture only; payment route returns HTTP 503. RHEL OpenSSL 3 query engine explicitly selected at deployment.
- Mobile run 46300959513: unsigned iOS IPA produced; Android SDK setup failed on obsolete tools package. Explicit SDK packages configured for next run.
- Public DNS/TLS and access gate remain outstanding; do not expose preview or accept real customers.
- Regulatory review: assess Bank of Ghana 2026 revised microfinance sector framework, digital credit licensing, payment services licensing and Ghana data protection obligations before any live operation.

### QA checkpoint — 29 November 2026
- Keep repository public, confirmed by GitHub. No production credentials or customer data in git.
- Android debug APK and unsigned AAB/iOS IPA built successfully in run 46301303247; direct APK published as prerelease qa-20261129.1.
- Synthetic read-only HTTPS preview: home and manual return 200 through Cloudflare; financial writes and live integrations disabled.
- Help & Manual present in 10/10 portal menus. All 65 navigable portal pages documented with screenshots; 68/68 JPEG assets served successfully. Existing PDF has 78 pages. Add automated manual coverage, screenshot recapture and release-version labeling for changed screens.
- Reviewed Variety Groceries payment/refund authority and Shiloh hosted checkout, verification and SMS patterns. Adopt separate merchant accounts, persisted reference, authoritative status proof, durable idempotency and reconciliation.
- Hubtel: implement current direct receive/send, hosted checkout, refund (original order and 45-day eligibility), bank transfer, SMS, OTP and approved payroll batch processing from merchant contracts; no automatic retries of ambiguous requests. Do not reuse credentials from other applications.
- Provider adapter implementation remains open pending safe execution and tests.

### Mobile manual layout checkpoint
- Repair narrow-width header by separating title from role and app controls; wrap previous/next labels in bounded grid cells; allow article, search and action labels to wrap.
- Add browser regression at 320, 360, 390, 430, 768 and 1280 CSS pixels. Deployment requires successful CI and public HTTPS smoke checks.

### Mobile portal responsiveness
- Remove conflicting modal margins from all portal call sites; constrain shared dialog and alert dialog width and height, wrap labels and preserve close controls. Contain cards and table scroll areas.
- Audit all ten portal menu views and the reported branch/agent dialogs through local browser fixture tests. Physical Android/iOS acceptance remains required.
- Current Android/iOS packages use a remote Capacitor WebView; independently rendered native UI remains a separate backlog deliverable.

## Commercial release gate — core web/API first
Native mobile development and desktop packaging are deferred until financial acceptance. Keep the repository public and the deployed preview synthetic and read-only.

- [ ] Lending: define explicit interest rate basis, repayment frequency, day count and fee policy; snapshot approved product terms; exact pesewa schedules with final-installment residual; independent appraisal and approval; atomic activation; partial repayment, early settlement, arrears and write-offs.
- [ ] Member savings: institution and branch membership; collection receipts; savings and rotating group liabilities; payout entitlement; teller and agent cash custody; duplicate prevention and reconciled withdrawals.
- [ ] Accounting: canonical chart of accounts, normal balances, source-linked journal entries, immutable operational reversals, period locks, trial balance, balance sheet, income statement, cash flow and general ledger-to-subledger reconciliation.
- [ ] Treasury: durable payment intents, verified settlement evidence, reconciliation, refunds, payout approval, provider-specific test contracts and encrypted admin-configured secrets. No customer funds until verified.
- [ ] Payroll and statutory reporting: persistent employee and pay-run records, effective-dated Ghana tax and SSNIT policies, approval, reconciliation and professional review.
- [ ] Security: tenant isolation, scoped roles, revocable sessions, login throttling, access audit, data protection, masked credential configuration and key rotation.
- [ ] Operations: PostgreSQL migration, backup/restore, concurrency and crash recovery tests, observability, accessible interfaces, physical-device UAT and accountant/compliance acceptance.

Checkpoint: journal controls implemented at 0f66dae; backend verification passed in run 46306337502. Full portal layout audit (run 46305842661) covered 150 views and found six residual geometry failures; targeted corrections committed at dec8864 and require rerun. Do not claim the release is deployed or certified until evidence confirms it. Existing loan rules and local demo records are not approved production accounting policies.

Platform decision: Android/iOS currently use Capacitor remote WebView; desktop uses Tauri remote bootstrap and Rust tray integration. After the financial API stabilizes, evaluate independently rendered cross-platform mobile UI, and a locally bundled desktop frontend with secure OS integration, printing, session locking and signed installers.

### Lending and accounting checkpoint
- Exact integer quote engine and regression cases: principal, interest, fee, net, residual, daily/weekly/month-end dates. Existing full-term flat rate is an explicit provisional catalog assumption, not approved commercial policy.
- Persist immutable quote with application and audit in one transaction. Instant products remain pending; no automatic funding.
- Internal wallet funding is distinct from provider settlement; external bank/MoMo requests fail closed until durable provider workflow. Wallet posting uses gross principal, net wallet liability and fee income as provisional chart-of-accounts treatment requiring accountant approval.
- Schema adds nullable quote snapshot; old loans must be reviewed, not inferred or retroactively rewritten. Migration and UI integration pending before deployment.
- Continue with authoritative repayment allocation, account mapping, interest recognition, approval atomicity, reconciliation, idempotency and PostgreSQL.

### Repayment checkpoint
- Add server-side wallet repayment against the persisted quote, oldest installment first and principal before interest within each installment (provisional policy). Atomic loan balance, wallet debit, receipt, journal and audit; unique request IDs for repeat submission. Reject overpayment, legacy unquoted loans and unrelated customers. No external settlement, penalty or early settlement discount is inferred.
- Require UI confirmation, repayment receipt retrieval, concurrency and insufficient funds regression, accounting policy approval, and additive database migration before deploying.

### Susu collection checkpoint
- Explicit membership and role-scoped group list; new contributions require active customer membership, exact configured amount and active group round. Fixed daily/weekly period (Monday UTC) is provisional; no unapproved top-ups, split payments, agent cash or backdated posting.
- Atomic wallet debit, membership liability journal, receipt and audit; duplicate request and period constraints. Legacy records without a receipt are not backfilled automatically. Membership administration, real member count, approved schedule, reconciliation, group payouts and migration acceptance remain open.

### Payout eligibility checkpoint
- Evaluate explicit proposed periods, roster, beneficiary and configured amount against verified contribution transaction and two-sided journal evidence. Reject incomplete, duplicate, unrelated or legacy unreconciled collections and roster mismatches. Read-only treasurer-scoped assessment; a positive result is NOT payout authority.
- Remove simulated payout completion, bulk completion and local round rotation from the treasurer interface. Pending: immutable approved cycle/round schedules and roster snapshots, independent maker-checker approval, once-only payout transaction, confirmed external settlement, next-round transition and positive end-to-end release tests. Existing synthetic groups are intentionally ineligible until reconciled.

### Deployed QA and loan schedule checkpoint
- Combined release 98e80a1 passed run 46309946611 and was deployed after verified backup and additive migration rehearsal. Both services active, HTTPS manual 200, payment gate 503, financial write gate 405. Existing synthetic records preserved; legacy memberships and quotes not inferred. Migration script cb986ad also passed CI.
- Contractual schedule calculates exact installment balances, arrears and days past due in Ghana UTC; current receipts reconcile to cumulative principal and interest. Legacy or inconsistent records return explicit unavailable status. No penalty, grace period, rebate, restructure or automatic write-off assumed. UI integration and end-to-end CI required.
- Server financial statement implementation remains open after blocked execution; do not treat mock statement totals as certified.

### Authentication checkpoint
- Canonical Ghana telephone normalization, numeric PIN validation, asynchronous password comparison, bounded per-account attempt budget and dummy comparison for unknown users. Recheck current account identity/role against the database on authenticated requests; profile cannot fall back to stale JWT claims.
- Single-process throttling is a foundation only; durable shared rate limiting, MFA, revocable sessions, account disablement, credential rotation and tenant isolation remain open.

### Revocable session checkpoint
- Persist independent server session identifiers and expiry, require a current unrevoked session on authenticated requests, revoke the current session at logout. Legacy JWTs must reauthenticate after migration. Do not store raw bearer tokens in the session table.
- Frontend requests logout before clearing local credentials. Offline sign-out cannot confirm server revocation; preview reverse proxy must explicitly support the logout endpoint on verified deployment. Additive AuthSession migration and end-to-end tests pending; durable throttle, MFA, disablement and tenant separation remain open.

### Ghana payroll calculation checkpoint
- Official GRA September 2026 PAYE amendment: https://gra.gov.gh/news/portfolio/amendments-income-tax-act-2026-act-1178/ ; deductions/allowances https://gra.gov.gh/domestic-tax/tax-types/paye/ . SSNIT 2026 earnings notice: https://www.ssnit.org.gh/wp-content/uploads/2026/01/Public-Notice-Min-Max-Insurable.pdf ; contribution allocation https://www.ssnit.org.gh/become-an-employer/ .
- Restricted regular resident monthly cash payroll estimate, September–December 2026, integer pesewas. Employee pension 5.5%, employer 13%, combined allocation 13.5% to SSNIT and 5% Tier 2, not extra deductions. Earnings outside reviewed pension band, other periods, benefits, reliefs, nonresident/casual workers, bonuses and overtime require separate validated policies.
- Draft estimate endpoint, no accounting post or transfer; sample payroll approvals and payment notifications disabled. Persistent employees, effective-dated approved rules, pay-run snapshots, maker-checker, filing, settlement, payslip and exceptional cases remain open. Accountant review required.

### Tier 2 pension registry
- Admin registers trustee/scheme and scheme reference, payroll staff code/name, per-staff provider membership ID and effective month. Persistent assignments, unique scheme reference, staff code, per-scheme member ID and staff/month; later assignments retain history. Accountant read-only API; customer access denied. Audit records exclude member identifiers.
- Administration card in Payroll; uses separate canonical staff roster because legacy payroll employees are sample data. No automatic import or guessed staff identity. Provider licensing review, correction workflow, employee master record integration, period-specific remittance exports and payment/filing remain open.

### Tier 2 draft reports and QA deployment checkpoint
- Release 1327fd7 passed CI 46313707157; verified archives deployed after additive schema rehearsal and backup. Existing records preserved, both services healthy, manual 200, payments 503, public registry writes 405. Public QA must not contain real staff identities.
- Draft report calculates 5% Tier 2 for selected staff, selects the effective scheme as at the requested month, groups by provider, reconciles assigned and unassigned totals, rejects duplicate/unknown staff, and exports an explicitly draft CSV with member IDs. Not a statutory return or approved payroll. No funds move.
- Pending: canonical salary and employment master, payroll run persistence and approval, correction/transfer workflow, provider-specific filing format and licensing verification, actual remittance and reconciliation, secure institution-scoped access.

### Effective-dated payroll salary checkpoint
- Persistent salary versions per registered staff: basic, housing, transport and other taxable cash allowances in pesewas. Validated regular monthly policy; new versions preserve history and reject backdated insertion. Stored-roster draft report selects applicable salary and pension membership, exposes missing salaries and membership, and never approves payroll.
- UI salary structure and stored report controls; historical salaries remain reviewable. Pending employment eligibility/status, employee-master integration, correction workflow, approved salary policy, immutable pay-run snapshots, maker-checker, payslips, postings and remittance. Public preview remains read-only.

### Draft payroll run and salary deployment checkpoint
- Release 3f03528 passed CI 46316694970 and deployed with checksum-verified archives, preserved 20 original table counts and verified backup. API/web active, manual 200, payments 503, salary write gate 405.
- Persist one immutable calculation snapshot per supported period using the full registered roster, selected salary version IDs, scheme membership and reconciled totals. Reject missing salary/membership, duplicate month and review replay. Admin prepares, independent accountant records review or rejection; review never authorizes settlement/posting. UI in administrator Payroll and accountant Dashboard.
- Open: eligibility and employment lifecycle, correction/replacement of rejected runs (one draft per period currently), independently approved statutory policy, durable approvals, payslip distribution, pension and PAYE returns, accounting posting and settlement. CI and additive run-table migration pending.

### Draft payslip checkpoint
- Server projection from immutable payroll snapshot validates the complete calculation and includes employee, period, earnings, mandatory pension, PAYE, net, employer contribution and Tier 2 provider/member ID. Reconciled draft only; no additional Tier 2 deduction. Admin/accountant access only.
- Printable draft payslip with display branding, browser print/PDF option, explicit watermark/status. Company configuration is not yet authoritative employer identity; print on physical native devices remains unverified. Employee delivery, approved payslips and statutory submissions remain open.

### Payroll eligibility checkpoint
- Explicit whole-month eligibility history per staff member: eligible, excluded, or requires review, with effective month and reason. Missing or unresolved decisions block draft-run preparation. Excluded staff are recorded in the snapshot without invented earnings; eligible staff must have salary and scheme details.
- Admin eligibility form and history, accountant visibility of exclusions, regression fixtures for missing eligibility and explicit exclusion. This is a restricted full-month eligibility workflow, not complete employment lifecycle/prorating. Additive migration and CI pending.

### Statutory payroll reconciliation checkpoint
- Saved-run read-only summary revalidates each immutable payslip, rejects duplicate employee IDs and corrupted deductions, reconciles gross/net, employee/employer pension, PAYE, Tier 1/Tier 2 and total employer cost, and groups Tier 2 liabilities by scheme. Draft summary and CSV export available in run review; no posting or settlement.
- SSNIT/TIN identifiers, Tier 3 policies, provider-specific statutory layouts, reviewed approvals, actual journal liability posting, settlement evidence and formal filing remain outstanding.

### Staff statutory references checkpoint
- Effective-dated SSNIT and GRA taxpayer references with cross-staff conflict check, admin-managed form, masked history display, and audit records without personal reference values. Snapshot captures applicable references and explicitly unverified status; statutory summary flags missing identities. No agency verification, returns, or remittance. SQLite concurrency/database enforcement and institution isolation, identity-data encryption and access review remain outstanding before real staff data is used.

### Rejected payroll correction checkpoint
- Deployment ac57142 passed CI 46318615648, verified archives and additive migration preserving 21 original tables. Both services active; health OK; manual 200, payment gate 503 and payroll write gate 405.
- Rejected runs support an append-only successor snapshot with distinct ID and revision number. Original calculation and review retained; only latest rejected draft eligible; one successor per rejected ID, independent review on replacement. UI displays revision and superseded status. No payout or accounting authorization. Current master-record correction restrictions remain; further controlled correction of same-month salary or statutory input is outstanding. CI and additive migration for correction table pending.

### Salary correction checkpoint
- Append-only same-effective-month salary amendments with correction reason and actor audit. Stored roster reports and new payroll revisions select latest amendment; source IDs captured. Historical runs remain unchanged. Admin form provides amendment history. No financial authority. Independent review required for new draft revisions; correction of eligibility, member IDs and statutory references remains outstanding.

### Preview truthfulness checkpoint
- Removed unsupported licensing identifier, transaction-security claims, member counts, transaction volume and USSD availability from login. Added explicit synthetic-data QA notices to login and all authenticated portal layouts. Regulatory approval and provider activation remain outstanding; no real customer/staff records or funds permitted in public preview. Browser layout CI pending.

### Financial statement presentation checkpoint
- Removed local-only statement finalization and misleading period-lock success. Sample statement cards, details, trial-balance illustration and CSV exports explicitly identify unverified sample content. Server-authoritative statements and approved accounting-period closure remain outstanding; no regulatory report may be submitted from sample data.

### PostgreSQL compatibility checkpoint
- Add isolated PostgreSQL 16 service to GitHub CI with ephemeral credentials and synthetic seed. Generate a CI-only schema from the canonical Prisma models, validate/generate/build, and run existing domain regressions. No deployment artifact from this job; preview continues on SQLite.
- This tests engine compatibility, not data migration or production concurrency. Pending: versioned PostgreSQL migrations, copy and verify non-synthetic source data only in authorized environment, constraint/transaction stress testing, tenant-scoped schema, backups/restore, and controlled cutover.

- PostgreSQL fixture seed now explicitly restricted to the local CI database identity and CI environment; no production database wipe command is introduced. Mobile portal regression verifies the QA warning and absence of unsupported license/finalization claims.

### PostgreSQL concurrency checkpoint
- Initial PostgreSQL 16 domain job in CI 46320830522 succeeded alongside the SQLite domain job. Compatibility proven for existing synthetic domain regressions, not production cutover.
- Add concurrent correction/review requests in disposable PostgreSQL CI and assert one successful revision, one conflict, one persisted successor and one independent review. SQLite sequential regression retained. Results pending. Broader transaction concurrency, restore rehearsal and tenant separation remain open.

### PostgreSQL recovery checkpoint
- CI 46321062366 passed SQLite, PostgreSQL (concurrent revision/review tests), and web checks. Deployed checksum-verified SQLite preview runtime ccd0561 after backup and additive rehearsal; 26 original table counts preserved, both services active, manual 200, payment gate 503, payroll-write gate 405.
- Loan quotation backend commit 2d74ecf passed both database domain jobs in run 46321769341; web pending at observation. Customer UI still has legacy estimate and requires completion; do not represent quotations as approved.
- Add CI-only PostgreSQL custom-format backup/restore into a distinct disposable database, then compare all table contents by deterministic SHA-256 fingerprint and compare column, constraint and index definitions. No production database touched and no backup uploaded. CI result pending; production backup scheduling, encrypted retention and cutover rehearsal remain open.

### Statutory portal safeguards
- Retired obsolete local annual PAYE calculator in GRA portal; directs to server salary calculator and embeds saved-run reconciliation. SSNIT portal also exposes saved payroll runs. Disabled simulated filing creation/submission in UI and store; sample receipts clearly identified as unverified. Formal return creation, statutory format approval and verified agency payment evidence remain open.

### Versioned PostgreSQL migration checkpoint
- Latest PostgreSQL CI 46322188720: 128 domain assertions passed, zero failures; recovery verified 26 tables and 133 synthetic rows with identical column, constraint and index definitions. SQLite and web also passed.
- Generated initial PostgreSQL schema migration offline using Prisma 6.19.2, from empty to canonical datamodel. 26 CREATE TABLE statements, no DROP/TRUNCATE/DELETE statements. Migration lives in separate PostgreSQL directory; CI generates its schema beside the versioned migrations, applies them to disposable service, checks migration status and verifies no schema drift before seeding and regression. This is an empty-database baseline, not permission to apply it to an existing database. New CI result pending. Production data transfer and institution isolation still require separate acceptance.

### Cross-engine migration rehearsal checkpoint
- CI 46324050079 passed all three jobs, including versioned PostgreSQL migration, migration status, schema drift, domain concurrency and backup/restore.
- Added CI-only transfer rehearsal from checksum-verified seeded SQLite fixture to a separate empty PostgreSQL database using the versioned migration. Tables are imported in foreign-key dependency order, integers preserved exactly, timestamps normalized to millisecond precision, booleans explicitly converted, all fields compared after transfer. Re-run full financial-domain suite against transferred fixture. No production database access, no real data, and no destructive operation. CI pending; migration of actual non-synthetic records, reconciliation and secure cutover not authorized by this test.

### Susu cycle planning checkpoint
- Cross-engine CI 46325093642 PostgreSQL job passed transfer, full domain regression after import, and restore. Web job pending at observation.
- Add scoped treasurer roster and draft cycle calculator: exact active customer roster, one beneficiary per round, consecutive nonoverlapping daily/Monday-weekly periods, future start, bounded provisional policy, exact pesewa totals. Legacy groups with prior contributions or mismatched roster are not eligible. Draft preview is not persisted and does not authorize collections, payouts or rotation. Unit and negative API regression added; permanent plan, correction and independent review remain to implement.

- Treasurer UI loads actual managed groups and server roster, permits ordering of verified members and calculation preview, and labels legacy sample cards. No simulated plan fallback. Existing fixture groups are blocked from new-cycle planning; positive pure calculation tests passed (2/2). CI and persisted proposal/review still outstanding.

### Saved susu cycle proposal checkpoint
- Append-only revisions linked to existing group, unique group/revision and unique successor; treasurer scoped to managed group; accountant independent review, recomputation of roster and terms against current database, compare-and-set decision, serialized transactions and audit. Rejection preserves original and permits a corrected successor. New synthetic two-member QA group used for positive tests. PostgreSQL additive migration generated offline; SQLite preview allowlist updated.
- Treasurer save and correction controls and accountant review dialog added. No collection schedule is activated by review, no financial settlement or round rotation. Actual plan activation, membership lifecycle, schedule enforcement, positive fully funded payout and institutional scoping still required. UI and integrated CI pending.
- Cross-engine CI 46325093642 fully passed: 26 domain tables and 43 synthetic rows transferred exactly; 128 assertions passed after transfer. PostgreSQL restore also matched 27 tables (including migration history) and 134 rows.

### Schedule authorization and collection guard checkpoint
- Distinct treasurer maker, accountant reviewer and administrator schedule authorizer. One authorization per group and reviewed draft; revalidate current roster, amount, dates and rotation before recording. Schedule authorization is not payout authority.
- Verify stored plan against live group roster/terms, enforce current authorized round and collection period, and require authorized beneficiary and periods in payout-readiness assessment. Legacy collection path restricted to existing synthetic CI fixtures only. Current public write gate remains in place. Tests for early collection rejection and changed beneficiary/period; positive pure schedule test. UI and full CI pending. No actual payout or external settlement implementation.

- Admin schedule-authorization panel, accountant review and treasurer history show schedule authorization separately from payout permission. All actions require confirmed server responses. Existing synthetic groups are intentionally not authorized; public writes remain disabled. Combined CI pending.

### PostgreSQL runtime release checkpoint
- Combined verification 46326018012 succeeded for schedule authorization, collection-window enforcement, cycle proposal review, migrations and responsive web.
- User confirms PostgreSQL preference. Add separate checksum-verified PostgreSQL API runtime artifact after native PostgreSQL regression, restore, cross-engine import and post-transfer regression. Assert generated Prisma client provider is PostgreSQL, bind manifest to source SHA, retain versioned migrations; keep SQLite preview artifact distinct.
- VPS has a local PostgreSQL listener but authorized provisioning credentials are unavailable. Do not change shared authentication, reuse credentials from another application, or restart the shared database server. Need dedicated iSusuPro database/role and securely configured connection settings before controlled synthetic preview cutover. Shared cluster version, privileges, dedicated database backup and transfer validation must be established first. SQLite fallback remains online; no real funds or personal records.

### Proposed payroll accrual checkpoint
- PostgreSQL runtime artifact 46326626388: database jobs passed and PostgreSQL-specific archive uploaded; combined web verification pending at observation. Deployed release 10cc179 from successful 46326018012, additive backup preserved 26 original tables, both services active, manual 200, financial gates maintained.
- Read-only proposed payroll accrual derived from immutable reconciled payroll snapshot, with gross salary and employer pension expense classifications, separate net salary/PAYE/Tier 1 liabilities and Tier 2 per scheme. Exact integer debit/credit reconciliation. No account IDs assigned or journal mutation; chart mapping, approval, posting and settlement remain outstanding.
- Proposed accrual panel in administrator/accountant payroll-run review displays balanced debit and credit classifications and scheme-level allocations. Unit tests passed (2/2); integrated CI pending.

### Restricted Tier 3 scenario checkpoint
- GRA current guidance https://gra.gov.gh/domestic-tax/tax-types/paye/ identifies a combined employee/employer qualifying provident fund deduction ceiling of 16.5% of basic salary and September 2026 PAYE rates. NPRA overview https://npra.gov.gh/about-us/history-background/ identifies voluntary Tier 3 provident fund/personal pension schemes.
- Separate employee-only draft scenario uses integer pesewas, existing mandatory pension policy, combined cap floored to pesewa, progressive PAYE and exact liability reconciliation. Reject amounts outside restricted scope; zero contribution matches baseline. Assumes qualifying scheme and no other voluntary contributions; no employer match or excess treatment inferred. No saved run or statutory report mutation. Pending scheme/membership registry, employee election, employer contribution policy, effective-dated approval, persisted payroll integration, accrual and remittance acceptance.
- Admin/accountant Tier 3 scenario dialog displays contribution ceiling, PAYE before/after, estimated tax saving and net salary change. Unit tests passed 2/2; full CI pending. PostgreSQL runtime-only package build 46326626388 completed successfully; VPS database provisioning remains blocked.

### Tier 3 registry checkpoint
- Combined Tier 3 estimate and accrual release 46327384637 passed all three CI jobs. Added separate Tier3Scheme and effective-dated Tier3Election models, PostgreSQL additive migration and SQLite preview allowlist. Admin records scheme, staff member reference, employee and employer fixed amounts or zero stop election. Later-only history and duplicate/cross-staff reference checks in serializable transaction. Accountant read-only registry; both portals display recorded unverified state and masked reference. No automatic deduction, scheme eligibility proof or payment. API tests cover role denial, duplicate version, zero stop and unchanged saved payroll. Integrated CI pending.
- Next: independent scheme/election review, verified qualifying tax assumptions, salary-cap revalidation, immutable payroll policy version and downstream statutory/accrual reconciliation. No automatic use of unreviewed elections. PostgreSQL runtime ready but shared cluster provisioning credentials remain unavailable.

### Independent Tier 3 review checkpoint
- Immutable, unique review records for schemes and elections; separate accountant and recorder, documentary reference and note, no implicit agency verification. Positive elections require reviewed scheme, member reference and applicable effective salary; combined contributions checked against restricted 16.5% basic-salary ceiling. Zero elections separately reviewable. Admin and accountant registry shows status and accountant can record review or rejection. No posting or payroll change. Existing records without scheme recorder require remediation; rejected records cannot currently be re-reviewed. PostgreSQL versioned additive migration and SQLite preview allowlist extended; integrated tests pending.

- Period readiness report chooses effective election, salary and eligibility; separates no election/excluded, unreviewed stop, missing scheme/salary, exceeded ceiling and changed salary from reviewed candidates. Candidate totals are informational only, not included in pay-run arithmetic. Tests added for reviewed candidate and pending zero election.
- Add server-backed readiness report to both Tier 3 registry portals; monthly candidate and blocked counts, separate employee/employer totals, explicit reason for each employee. No posting or salary mutation. Registry release 46328188075 passed all three CI jobs; combined review and readiness builds pending.

### Integrated voluntary payroll checkpoint
- New immutable draft payroll runs incorporate only independently reviewed effective elections, including zero stop elections. Revalidate current basic salary, reviewed scheme, member reference and combined cap; reject unresolved or changed elections. Employee contribution reduces chargeable cash pay, employer contribution increases employer expense, both create proposed Tier 3 liability. Restricted qualifying scheme assumption per GRA PAYE guidance; no actual statutory approval or payment.
- Historical snapshots remain unchanged. New snapshots preserve election/review references and separate voluntary policy identity. Draft payslip, statutory totals, scheme allocation and balanced accrual all recompute from snapshot. UI and CSV/print expose voluntary amounts. Existing six payroll projection unit tests passed; integrated positive and negative CI tests pending.
- Remaining: scheme/election correction and re-review, employer tax treatment acceptance, institution security, approved ledger/posting/settlement.
- Dedicated voluntary payroll regression tests cover employer-only treatment, combined ceiling and stale review, snapshot corruption, per-scheme liability, immutable historical payslip and balanced accrual.

### Internal remittance detail checkpoint
- Draft staff-level PAYE and Tier 1/2/3 remittance reconciliation, separate employee/employer voluntary amounts and scheme totals, calculated from the immutable saved run and checked against statutory summary. Deliberately excludes personal statutory and membership references, no external filing or payment. Internal report only; agency/merchant file format and independent payment approval remain outstanding.
- Readiness release a679864 deployed from successful 46328903352, all 30 original tables preserved, both services active and write gates maintained. Integrated voluntary payroll unit tests 3/3 passed; SQLite domain also passed at a4ab36a, combined verification pending.
- Added admin/accountant read-only staff remittance report and internal CSV with formula-safe cells and scheme totals. No bank account, mobile money number, statutory ID or member reference export. Unit test passed; combined CI pending.

- Before independent review, recompute saved payroll arithmetic and compare header, roster count, mandatory pension and all aggregate totals with immutable rows; reject corrupt snapshots, permit rejection/correction, and retain legacy zero Tier 3 compatibility. Serialize draft preparation and surface concurrent changes as conflict. Unit regression added.

### Consolidated payroll deployment and period review
- All six integrated payroll release runs through 46329979641 succeeded. Deployed release 72264b5 from checksum-verified CI archives, verified backup and additive rehearsal preserved all 32 original tables; API/web healthy, manual 200, payments 503, payroll write gate 405.
- Add month-specific independent re-review of a previously reviewed positive election, using the currently applicable salary and ceiling; unique election/month evidence record, separate actor and audit. Reject superseded elections, excess amounts and duplicate month reviews. Readiness and new payroll snapshots select exact-month review evidence, never rewrite previous payroll. Accountant UI exposes review history and month selection. Additive PostgreSQL migration, synthetic regressions and UI committed; CI pending. Same-month correction of rejected elections or already-reviewed month evidence remains outstanding.

### Candidate chart of accounts
- Server-defined versioned chart candidates for assets, liabilities, equity, income and expenses; explicit normal balances, preserved legacy aliases and distinct mandatory/voluntary payroll liabilities. Member savings/wallet principal explicitly classified as liabilities. Payroll accrual lines carry proposed account codes; no historical journal rewrites or posting authority, balances or final chart approval. Accountant acceptance, approved chart persistence, opening balances and authoritative financial statements remain open.

- Catalog review persists version/revision, SHA-256 snapshot, preparation note, independent accountant review/rejection and immutable replacement after rejection; source definitions compared before review. Admin/accountant UI shows definitions, normal sides and historical proposals, payroll accrual displays candidate codes. No approval to post, no balance or operational accounting mutation. Unit tests 7/7 passed; combined CI pending.

### Funded susu payout lifecycle checkpoint
- Add authoritative current-round assessment from stored authorized schedule; exact verified contribution receipts and journal/transaction references. Treasurer records immutable evidence-bound funded-round proposal with SHA-256, correction successor after rejection; accountant revalidates live evidence and records independent decision. Legacy schedules and incomplete pools cannot prepare a proposal.
- Add once-only internal wallet settlement implementation restricted to isolated non-production GitHub CI, explicit synthetic fixture DB and group. Distinct administrator, verified current evidence, unique draft/group-round receipt, exact wallet credit, savings liability debit/wallet liability credit, CAS round advance and audit in one serializable transaction. No external provider, no live settlement permission or production gate relaxation. Positive tests exercise actual two-member contributions through API, review, retry, concurrent PostgreSQL settlement, balanced journal and one round advance.
- Treasurer, accountant and admin interfaces display reconciled evidence, preparation/review history and synthetic receipts only; public preview has no settlement action. Legacy sample payout cards explicitly labeled. PostgreSQL additive migrations and SQLite preview allowlist extended; full CI pending. Actual financial policy, chart/opening balances, institutional isolation and commercial acceptance remain required.

- Add browser fixture coverage for the new accounting catalog, Tier 3 registry and funded payout review dialogs across admin/accountant/treasurer at 360 and 430 px. Explicit fixture responses exercise populated records and verify modal geometry, not real authentication or settlement.
- Source-linked payroll accrual posting execution was blocked; no source edits applied. Do not represent draft accruals as posted entries. The earlier reviewed chart and synthetic payout work remain separate.

### Reconciliation presentation safeguard
- Removed sample bank/MoMo reconciliation's local Match & Post action and success claim. Store resolution no-op; sample figures and status clearly labeled; narrow browser test checks absence of posting controls. Actual statement import, proof matching, adjustment authorization and reconciled financial reports remain outstanding.

- Strengthen verified contribution evidence: original group/member/UUID request must produce the exact transaction reference; receipt and transaction must match Ghana period, currency, amount, status, journal identity, actor and both liability postings. Unit tests cover altered identities, date, currency, amount and journal sides. Legacy missing references remain ineligible.

- Pure statement matching foundation: exact single reference/date/direction/integer amount candidates; duplicates and mismatches unresolved even if total differences are zero. No claim of bank authenticity, closing balance reconciliation or posting. Unit tests cover ambiguity, mismatch, invalid dates and precision. Still requires verified import, persistence and review integration.

- Populated dialog browser job 46332311355 failed because the first matching text was a hidden native select option, not visible payout history. Correct the fixture selector to require visible text. Backend SQLite/PostgreSQL payout runs 46331876093 and 46331957807 passed; public payout interface release 8bd2d00 is fully verified. Coordinate deployment with concurrent checkout activity.

- Settlement CI 46331876093 passed: PostgreSQL 210/210 domain checks before and after cross-engine transfer; concurrent settlement one winner, exact credit, balanced journal and once-only round advance; restore 37 tables / 203 rows, transfer 36 tables / 53 records. Combined UI release 46331957807 passed all three jobs. Expanded populated-dialog browser run 46332311355 failed because the selector matched a hidden select option instead of visible proposal text; corrected selector, rerun pending.
- Role-restricted stateless comparison API validates bounded evidence arrays, exact integer amounts, date, reference and direction. No stored statement, financial adjustment or settlement authority. Domain tests exercise exact match, ambiguity, precision and customer denial.
- Accountant reconciliation dialog parses bounded tab-separated evidence rows, includes a synthetic example, renders candidate/unresolved details and explicitly distinguishes net movement from verified balances. No local fallback or posting; full CI pending.
- Statement comparison browser fixture exercises example input parsing, request precision, visible candidate and unresolved evidence, and bounded dialog geometry at both mobile widths. Verified deployment of 8bd2d00 observed with healthy services and public manual HTTP 200; newer reconciliation changes awaiting CI.
- Optional supplied opening and closing balances now independently roll forward by signed statement movements. Exact transaction matches cannot conceal inconsistent openings, closings or missing/ambiguous rows. Arithmetic-only status never constitutes verified reconciliation. Tests added for mismatched closing and opening balances, zero differences with unrelated references, and invalid precision.
- Optional balance evidence exposed in the accountant comparison dialog, four exact cedi inputs, expected closing and per-source roll-forward variance, opening/closing differences. Synthetic example demonstrates individually consistent movements but differing closing balances. Browser fixture verifies request and unresolved arithmetic status; four pure tests passed.

### Saved supplied reconciliation evidence
- Administrative comparison snapshots include same-period source rows, both supplied balances and recomputed report, SHA-256 integrity, request UUID idempotency and audited independent accountant decision. A reviewed discrepancy remains unresolved; no adjustment, verified bank statement, accounting posting or settlement. PostgreSQL additive migration and domain tests added. Preview remains synthetic and read-only; source authenticity and institutional scoping remain outstanding.
- Admin comparison preparation and request-UUID retry controls, read-only original evidence history and accountant independent review interface added. Review keeps unresolved differences visible; no match/post action. Full CI pending.

### Native QA bootstrap hardening
- Align mobile/desktop default with existing HTTPS QA origin; reject credentials, non-root paths and cleartext except explicit local emulator development. Extract bootstrap into a local script compatible with the Tauri CSP; bounded credential-free reachability probe, retry and offline state instead of automatic navigation after a network error. Remove unsupported offline collection and compliance claims. Existing Capacitor/Tauri shells remain hosted WebViews, not independent native apps; signing and device acceptance remain outstanding.

### Readiness and deployment evidence
- Reconciliation release 3ed66dd deployed from successful 46333402263; checksum verified archives, 36 original SQLite tables preserved, both preview services active, manual HTTP 200, payments HTTP 503 and reconciliation write gate HTTP 405.
- Native bootstrap 61e9d6f local validation passed; QA package workflows 46334105880 (mobile) and 46334102992 (desktop) dispatched against hosted preview. These are shells, not completed native clients.
- PostgreSQL client available on VPS; no server binaries located in standard installed paths, shared cluster credentials unavailable and multiple existing listeners. Do not install or restart a shared PostgreSQL service or reuse another application's credentials. Dedicated approved provisioning and cutover still required.
- Health probe now checks database connectivity without returning counts or raw failure details; no-store response and generic 503 if database is unavailable. Unit and domain regressions included.

### Independent native customer QA foundation
- Add separate Expo / React Native application in apps/mobile-native, dedicated Android/iOS QA identifiers, native component navigation and signed-in customer overview, wallets, recent transactions, susu memberships and contractual loan schedule. Fixed HTTPS preview origin, authenticated read-only routes, no local financial fallback, no writes. In-memory session, clear records on backgrounding or access failure, server revocation best effort. Four fixture API tests passed, dependency lock generated using SDK-compatible versions. Independent native JS export/typecheck CI added; device test, signing, all staff roles and financial flows remain unaccepted. No APK/IPA claim for exported JS bundles.

### Independent locally bundled desktop QA foundation
- Native mobile CI 46334878325 passed typecheck, four fixture API tests and Android/iOS bundle export. Existing Capacitor mobile build 46334105880 passed; Windows legacy desktop build passed, Linux dependency and macOS build remain under verification.
- Add separate Vite/Tauri customer QA project using local bundled React UI and shared read-only API validation; no remote WebView navigation or generic HTTP capability. Rust bridge fixes HTTPS origin, allows only authenticated read routes and login/logout, rejects path traversal and financial writes, disables redirects and limits response size. Distinct application identifiers, in-memory session and visibility lock. Windows/macOS QA build workflow and Rust route tests; not commercial or signed.

- Legacy native shell run 46334105880 succeeded on Android/iOS; desktop run 46334102992 succeeded on Windows and macOS but Linux apt failed because libappindicator3-dev conflicts with libayatana-appindicator3-dev. Remove the obsolete conflicting package; rerun. Independent desktop client source 85051c1 pushed, CI 46335323860 started.
- Add independent React Native binary build verification using SDK 58 (compile SDK 37, Xcode 26.4+), generated native projects and release JS bundling. Android QA APK uses the generated debug signing identity only; iOS IPA unsigned, not device-installable. No store release or commercial claims.
- Independent desktop CI 46335323860 TypeScript succeeded but Vite resolved parent PostCSS and mobile Expo tsconfig. Generate an exact local API source copy at each desktop build and isolate PostCSS/Vite configuration; no duplicate tracked API source. Rerun native package checks.

- Independent Android binary run 46335475939 failed because the runner SDK manager cannot locate platforms;android-37. Use the supported Expo SDK 57 template versions (compile/target SDK 36) and regenerate the dependency lock; no arbitrary compile SDK override. SDK 57/58 requirements verified against https://docs.expo.dev/versions/v58.0.0/. Existing SDK 58 JS bundle checks passed; SDK 57 native binaries require fresh CI. Corrected independent desktop build has passed Vite frontend compilation on Windows/macOS and entered Rust tests.

### Institution deployment boundary foundation
- Architectural decision: separate PostgreSQL database and restricted login role per institution/runtime, not shared-table tenant filtering. The current synthetic SQLite preview is explicitly allowlisted. Production-mode startup checks local binding, configured synthetic preview class and database/role naming, actual PostgreSQL database and role identity, privileged role attributes and CONNECT access to other iSusuPro instance databases. Reject mismatches before listening; no commercial activation. Unit fixtures for URL, role and cross-instance access rejection. Real provisioning, restricted grants, separate JWT secrets, tenant routing, branch scoping and adversarial cross-instance tests remain required. No shared PostgreSQL changes made.
- Health release d8f15f1 deployed from CI 46334436920, all 37 original tables preserved, database readiness reachable with no business counts, both services active, manual 200, payment 503, reconciliation write 405.
- Legacy desktop build 46335471504 succeeded on Linux, Windows and macOS after dependency fix. Independent desktop frontend and Rust tests progressed; SDK 57 compatible mobile lock regenerated and all four fixture tests passed.

### Commercial core priority and provider settings safeguard
- Owner confirmed web/backend/accounting/payment production readiness takes priority over further independent native client work. Preserve existing native build evidence; do not extend feature parity until commercial core acceptance.
- Existing Payment settings falsely inferred live status from key presence and persisted unverified credentials; SMS settings returned mock connection and delivery success. Replace both settings views with explicit readiness and entitlement requirements, retire local credential/activation/test mutations, disable the legacy unauthenticated JSON configuration endpoint before request parsing in every environment. No provider endpoint activated and no secrets requested or received.
- Hubtel evidence needed: receive/hosted checkout, disbursement, transaction status, refunds, callback verification, fees/limits/merchant entitlements, collection and disbursement account identifiers and credential scope. Use approved provider documentation and redacted examples; live credentials must only enter authorized protected server secret storage after implementation and review. Do not paste secrets in chat, public preview or GitHub.
- Responsive browser verification now visits the Payments and SMS/OTP tabs at both mobile widths and asserts there are no legacy credential, connection-test or activation controls. New provider settings change remains pending CI.

### Hubtel credential naming cross-check
- Reopened owner library Hubtel API Authentication, Online Checkout, Direct Receive Money, Direct Send Money and SMS references dated October 12, 2026. Sales Basic Auth uses API ID/API Key; SMS Basic Auth uses Client ID/Client Secret, plus approved Sender ID (11 characters maximum). Collection Account Number is merchantAccountNumber in hosted checkout; Direct Send Money requires Disbursement Account Number. Transaction/checkout IDs are per-payment references, not reusable credentials. No extra static Payment ID requirement found in these contracts.
- Compared Shiloh deployed source hubtel.ts and Variety Groceries mainline hubtel-payment-provider.ts / hubtel-sms-provider.ts. Both construct Basic Auth from clientId/clientSecret, payment has merchantAccountNumber and SMS has senderId; no actual credentials read or copied.
- Administrator Payments and SMS/OTP settings now show explicit separate field schemas with exact aliases, including previously missing SMS Client Secret and separate SMS Client ID. Fields are display-only in the synthetic preview; no input/save/test/activation or secret storage. Responsive test asserts all field labels and existing no-input gate. Protected configuration, service entitlement, independent provider verification and real payment/SMS activation remain outstanding.

### Hubtel server-side readiness inventory
- Add admin-only, no-store GET inventory of nine isolated systemd credential slots: collection, disbursement and SMS. Inspect regular nonempty private file metadata only, never contents. Independently report complete slot presence, not credential validity; verification remains not_verified and activation disabled even when all slots exist. No network call, credential write, secret export or provider activation. Unit and role checks added.
- Admin Payments and SMS readiness pages now query actual server-side slot metadata on request; display complete and partial group counts separately from unverified/disabled status. Browser fixtures assert even all three collection slots do not activate a service.
- Added docs/HUBTEL_CONFIGURATION.md with exact provider-to-field/credential-slot mapping, separate acceptance gates and protected provisioning boundary. No credentials loaded or copied. Public synthetic admin remains unsuitable for real credential entry; commercial administrator setup, actual provider integration and live acceptance remain open.

### Provider settings deployment and manual correction
- CI 46340111491, 46339964152, 46339880929, 46339559464 and 46337268370 succeeded. Deployed 2cc0922 after checksum verification and backup/rehearsal preserving 37 existing tables. API/web active; public manual 200, disabled payment config 503, unauthenticated credential inventory 401.
- Updated manual sections for admin integration settings and customer wallet, transfers, airtime, bills and USSD; removed obsolete live gateway activation, unverified fees, live USSD and payment delivery claims. Omit obsolete screenshots from changed sections until refreshed. Other legacy manual claims still require review; no commercial readiness claim.

- Add disposable PostgreSQL CI integration check: two separate instance databases and unprivileged login roles; verify production-mode synthetic runtime starts on the correct isolated database, the role cannot connect to the second instance, and startup fails closed when an unintended CONNECT grant is introduced. No VPS PostgreSQL access, role provisioning, existing cluster changes or commercial activation. Full CI pending.

- Previous full verification 46343172821 succeeded, including isolated PostgreSQL startup and cross-database denial. Extend boundary proof to reject runtime role memberships, database/schema creation and ownership of application relations. Apply actual versioned migrations with separate CI admin identity, allow runtime domain reads/writes only, prove a rolled-back synthetic write succeeds and DDL/migration-metadata access fails. Existing public SQLite preview unaffected. New full CI pending.

- Harden metadata-only Hubtel slot inventory against unsafe directory mode/ownership, symlinks, multi-linked files and invalid file modes/sizes. Synthetic temporary filesystem test verifies rejection; no actual credential values are read, created or copied.

- PostgreSQL startup now compares exact public domain table names against the generated Prisma models, requires each runtime DML privilege, and rejects runtime access to migration metadata. Unit checks cover missing/extra tables and privilege drift; CI deliberately revokes Wallet UPDATE and requires startup rejection. This verifies table presence and grants, not complete column/constraint drift (existing migration diff remains required).
- Release e2e4cb7 deployed after successful 46343172821, backup/rehearsal and 37 preserved tables; API and web active, database reachable, public manual 200, payment config 503, unauthenticated readiness 401. New schema boundary and credential metadata changes await combined CI.

### Contractual portfolio monitoring
- Release 055c833 passed 46344999170 (all three jobs), deployed with checksum-verified artifacts, backup and preservation of 37 original tables. API/web healthy; manual 200, payments 503, unauthenticated integration readiness 401.
- Add restricted read-only contractual aging of active/defaulted loans from stored quote and repayment allocations, explicit legacy/reconciliation exclusions, no borrower identifiers in aggregate, principal and interest outstanding separated from overdue installments and outstanding principal of overdue loans. Bounded 500 records and consistent transaction; no GL, regulatory PAR, impairment or collection authority. Unit and API regression added.
- Expose contractual monitoring in admin, accountant and compliance dashboards with explicit partial-coverage warning and separate aging balances. No personal identifiers, synthetic regulatory filing claims or unverified KYC percentage. Backend unit tests 2/2 passed, combined CI pending.

- Loan portfolio release 2cea9f6 passed CI 46354630202. Add receipt chronology checks (no pre-disbursement, future or invalid timestamps) to prevent arithmetically matching but inconsistent receipts from entering aggregate monitoring. Extend mobile browser fixtures to verify populated partial-coverage report at both widths for all three oversight roles. No changes to repayment posting or actual customer records.

### Recovery evidence and active execution sequence
- CI 46357162078 completed successfully for 2ae551b, including all three oversight portal populated portfolio fixtures.
- Add read-only SQLite recovery evidence: compare exact typed original field values and duplicate multiplicity across independent backup or additive-migration copies, verify integrity and FK checks, and verify schema equality for exact restore. No row values or hashes printed; five synthetic tests include equal-count mutation rejection. CI rehearses recovery of the post-regression synthetic DB. Full CI pending.

- Deploy 2ae551b with checksum-verified packages, backup and exact typed record preservation across all 37 original tables; public manual 200, API/web active, payments 503 and unauthenticated portfolio report 401.
- Retire local compliance mutation and fabricated FIC/BoG submission, acknowledgement and escalation controls; sample AML/STR/returns remain illustrative and cannot export as official evidence. Discard old persisted demo case outcomes during store migration, retain only menu selection. Add responsive browser assertions; actual compliance case management, protected evidence and regulator acceptance remain outstanding.

### Dependency remediation checkpoint
- Apply compatible audited framework and API dependency updates, aligning Prisma client/CLI within existing major. Isolated candidate audit: API 8 to 4 reported package advisories; web 112 to 54 advisory entries, critical 5 to 0. Residual high advisories require further remediation and commercial security acceptance. No forced major version upgrade; full CI required before any deployment. Do not publish detailed operational vulnerability findings.
- Add separate commercial dependency and tracked-history secret acceptance checks. Report counts or generic failure only, no raw findings, no provider credentials. Separate from synthetic QA build so passing QA CI never implies commercial security certification.

### SaaS / database-per-institution direction (2026-11-30)
- Owner mandates isolated demo and commercial deployment, subscription packages, automatic managed workspace provisioning and optional client server installation, online/offline desktop/mobile. Architecture and acceptance sequence in docs/SAAS_ARCHITECTURE.md.
- Commits ef8374a / fe492e8 / 2d144c0: five proposed packages, local-only /plans preview, pure eligibility/offline policy, independent control-plane workspace request migration and PostgreSQL CI rehearsal. No actual subscriptions, credentials, deployment, or device activation. Five unit tests passed locally. Web CI failed on Bun-specific test module typing; fixed at 15963b1 using node:test; new combined CI pending.
- Previous verified 2dc4f67 release now deployed; all 37 original tables preserved. Commercial secret-history scan passed, dependency acceptance failed; do not equate QA success with commercial authorization.
- Add control-plane migration 002 with immutable proposed package revision and matched subscription proposal, atomic idempotent request/proposal recording and exact conflict rejection. No billing, approval, license issuance, provider communication or public request endpoint. Disposable PostgreSQL CI tests reject mismatched revisions and activation.
- Control-plane CI now exercises two simultaneous identical request submissions and two different identities competing for a workspace slug. Require one durable request/proposal and exactly one winner for a conflicting hostname. Tests run only against disposable PostgreSQL, not actual provisioning.
- Extend disposable CI to provision an empty database from the persisted synthetic workspace request, migrate with a distinct non-superuser owner, restrict runtime DML and control-plane/cross-tenant access, start the isolated API, verify no demo user seeded and preserve the unapproved request/subscription state. This is an infrastructure rehearsal, not a live provisioning worker or activation.

- SaaS foundation 0af1299 passed full release CI 46364803413 including request replay and isolated provisioning rehearsal. Cloudflare design: change unreserved proposed hostname to first-level slug-isusu.lightworldtech.com to avoid nested TLS coverage assumptions and namespace conflicts. Add non-mutating exact-match DNS planning policy and three tests (absent, owned exact match, conflict/incomplete lookup). Actual zone access, origin DNS/TLS setup, authenticated provisioning worker and live routing verification remain outstanding.

- Cloudflare API token created by owner; dedicated protected token and zone ID slots not yet provisioned. Add read-only Cloudflare API client and local admin verifier, exact-name paginated inventory, expected active full zone, generic errors/no secrets, no DNS mutation. Four synthetic transport tests. Previous DNS release CI reports failure; run details returned 404 twice, so new full CI required. Existing preview stays protected.
- Separate control-plane migration 003 persists immutable managed DNS intent linked to exact workspace and matching subscription proposal. Enforces unique first-level hostname, fixed proposed origin, idempotent intent identity, no client-hosted managed DNS and no state change to created. CI-only tests added. Live DNS worker and verified activation remain outstanding.

- CI 46368743220 exposed a concurrent exact-replay race on the secondary unique slug constraint: `ON CONFLICT(id)` did not catch the competing slug insertion. Correct unpublished control-plane migration 002 to handle all uniqueness conflicts, then require the exact request identity and matching immutable fields; a different identity with an already-reserved name still raises unique violation. Retain real simultaneous client tests. No production migration applied.
- Prepared root-owned mode 0700 Cloudflare credential directory. Owner enters token and zone ID directly in private VPS terminal; no value requested in chat.

- Deployed verified release 1ba948d (CI 46368619930), exact original record values preserved in 37 tables, API/web active, public /plans 200, payment gate 503.
- Implement Cloudflare CNAME-only create component against official API contract with mandatory injected durable claim, exact re-check, one POST and independent reconciliation, no update/delete or activation. Four additional mock tests; no live worker/credentials used. Persistent authorized claim, origin/TLS routing and actual connectivity remain pending.

- CI 46372873322 and 46372582918 passed full release verification, including concurrent request replay fix and DNS intent registry. Commercial dependency gate remains failed. Owner SSH disconnected before credential entry; metadata check confirms both slots absent. Add private interactive root-only installer with hidden prompts, strict slot protection, no overwrite, reconnect-safe resume, and read-only verification. No secrets entered by agent.

- Owner installed both protected Cloudflare slots (root-owned mode 0600). User-token status endpoint verified active; zone details denied HTTP 403, provider code 9109. No DNS mutations. Owner must review exact zone resource scope, Zone Read/DNS Edit and optional IP restriction. Diagnostic now separates token activity from zone authorization; remains read-only and fail-closed. Two additional mock tests. GitHub Actions API currently returns HTTP 404, so full release evidence cannot be established.

- Owner screenshot confirmed correctly scoped DNS Edit/Zone Read and IPv4 filtering. Independent live read-only zone checks: IPv4 HTTP 200 expected zone/ID, IPv6 HTTP 403. Restrict dedicated Cloudflare transport to IPv4 with normal TLS verification, bounded response, no redirects and no global networking changes. Two mock transport tests; no DNS mutations.

- Add managed workspace manifest and exact hostname resolution, per-workspace directories/roles, isolated loopback port plan, product inventory collision checks and synthetic-only deployment class. Three local tests added. GitHub Actions evidence remains unavailable; no production service created.
- Migration 004 reserves one immutable release and two globally distinct web/API ports per managed DNS intent using a transactional allocation function. Added disposable PostgreSQL rehearsal for replay, cross-service conflict rollback and disabled activation. SQL not applied to VPS; full CI remains unverified.
- Add exact-host TLS Nginx candidate renderer for isolated synthetic workspace, strips forwarded host trust and preserves read-only QA restrictions. No configuration written to production Nginx. Local syntax rehearsal required before applying.

- Standalone generated Nginx candidate passed `nginx -t` using temporary self-signed fixture TLS only; no production reload, public certificate, or actual hostname provisioned.
- Add Ed25519 signed QA device entitlement verification protocol, binding workspace/device/user/package/exact managed origin and bounded 24-hour validity. Tests reject tampering, cross-tenant/device/user, untrusted origin, expired and commercial authority claims. Test-only signing keys; no production license issuance, activation, native integration or offline sync.

- Migration 005 persists immutable 14-feature package matrix (6/8/11/12/14 per proposed tier), exposes a subscription-linked proposed entitlement view and explicitly denies activation. Added disposable PostgreSQL matrix/restriction/immutability tests; full CI not accessible and no runtime authorization claimed.

- Migration 006 and parameterized rehearsal store implement durable one-shot claims and immutable terminal evidence for six ordered synthetic provisioning stages. Local tests exercise successful replay, uncertain DNS, failed evidence persistence, and parameterized store shape. PostgreSQL-specific tests added but not run here; commercial worker and approvals remain outstanding.

- Embedded PostgreSQL (PGlite 0.6.1) retry with 256 MB Node heap succeeded: migrations 001–006 and all corresponding SQL assertion blocks passed. Add pinned isolated QA harness, separate from deployed dependencies. Actual multi-session concurrency/role tests remain unverified for latest SHA due to Actions access; no shared VPS database touched. Two-workspace TLS routing rehearsal also passed (9aea20b).

- Migration 007 adds private workspace rehearsal overview, including allocation pending, unresolved attempt, review and completed fixture states, without exposing provider secrets or granting activation. Add bounded parameterized query adapter and two unit tests; no public endpoint or authenticated live back-office service yet.

- Pinned embedded harness successfully verified migrations 001–007. Extend harness to run the actual JavaScript provisioning orchestration and private report query over the embedded SQL state, including persisted stage claims and replay. No live provisioning or activation.

- Implement a private, read-only HTML workspace administration report directly from the validated query adapter, with result-set counts, package/hosting/subscription and provisioning state, no scripts, forms, external calls or activation. Unit tests and embedded SQL integration assertions added. This is not an authenticated live back-office web service.

- Add restricted read-only private report connection and DBA grant preflight: fixed local database/role, protected password-file slot, bounded parameterized inventory, read-only transaction, no arbitrary SQL, private HTML output, no public endpoint. Two mock connector tests. Actual role creation, grants and connection remain unverified because dedicated PostgreSQL administration is outstanding.

- Migration 008 persists immutable calendar-month software subscription quotes against the exact package/proposal revision, with exclusive next-month boundary, exact price in pesewas, idempotent quote identity and a unique month per proposal. Enterprise remains negotiated. Quotes cannot be paid or activated and do not touch institutional journals. Added embedded/CI assertions for replay, duplicate month, invalid period, price immutability and disabled activation.

- Embedded PostgreSQL migration assertions 001–008 passed, including monthly subscription quotes and actual SQL-backed rehearsal/report integration. Add interactive read-only PostgreSQL DBA access preflight and isolated bootstrap runbook. This addresses the missing administrative-access dependency without sharing credentials or modifying any current application. No actual production provisioning performed.

- Owner confirmed all four interactive DBA preflight checks true. Corrected prior CI lookup typo (actual repository christianagbotah/susuapp); full release verification 46396793140 at 46d7888 succeeded, including real PostgreSQL-domain, tenant isolation and control-plane registry; commercial security 46396792651 still failed dependency audit, secret-history passed. Prepared one-time interactive control-plane bootstrap pinned to that exact successful migration baseline, with root-private temporary DBA passfile, separate restricted owner/reporter roles, new-database-only grants, atomic versioned migrations/checksums, and actual reporter view-vs-base-table checks. Syntax and live GitHub release gate checked; no database or role created by agent. Owner must run private installer. No commercial activation.

- Dedicated metadata control-plane installation: owner completed the eight CI-verified migrations and restricted reporter configuration. Independently verified private report generation, expected database and role, read access to the inventory view, denied base-table and migration-metadata access, and denied public-schema creation. No customer workspace or activation. Cross-database connection privileges must be independently reconciled before commercial acceptance; do not modify unrelated application grants or use this reporter outside its fixed local control-plane query. Cloudflare read verification and demo health remain successful. Release verification 46406193160 for 7b0227c passed; commercial security acceptance remains failed.

- Owner approved central Lightworld corporate backoffice integration. Add versioned aggregate-only iSusuPro status export from validated private reporting query; bounded counts, no customer IDs or domains or credentials, no mutation or activation. Corporate admin integration lives in the separate private lightworldtech-website repository.

- Complete atomic aggregate snapshot publisher and mode/ownership/symlink validation tests. Corporate website draft PR 319 adds product-scoped permission, authenticated no-store API and existing-backoffice navigation/overview; 17 targeted corporate tests passed. Corporate full CI failed before build steps. No publisher timer, live web integration or commercial action deployed; both existing services remain online.

- Aggregate publisher runtime verified and installed (b9970e3, Release verification 46431871660); dedicated sandboxed service and enabled two-minute refresh timer (675dc61) passed syntax, one-shot and scheduled execution. Corporate consumer contract and protected filesystem boundary tests pass (corporate PR 319, ebd58e9, 19 targeted tests). Corporate full build remains blocked by Actions budget; no live corporate UI change. Keep commercial security, cross-database isolation and independently authenticated product management boundary open.

- Add standalone commercial storefront preview and independent CI artifact (shared five-package catalog, plan detail pages, demo/download/account information). Proposed domain split: commercial root at existing product hostname, separate permanent demo at `isusu-demo.lightworldtech.com`, isolated institution hosts and corporate administration. Cutover requires a verified new demo route and TLS, artifact review and rollback; no DNS change, checkout, live prices, account registration or commercial downloads enabled.

- Owner created central distribution DNS. Authoritative DNS resolves through Cloudflare; dedicated HTTPS host with Let's Encrypt certificate, scheduled renewal and scoped reload hook is live. Origin and Cloudflare edge independently returned 200 for landing and empty commercial release manifest; unknown paths, existing update tree and unpublished binary paths returned 404, POST returned 405. Existing demo plans still 200; existing update files preserved. Windows/macOS/Linux/Android/iOS directories reserved, no binaries published. Distribution contract and remaining publication gates in docs/DISTRIBUTION.md. Webuzo registration not performed; dedicated Nginx configuration manages this host. Commercial signing, checksums, artifact acceptance and publication remain outstanding.

- Release verification 46461007812 failed web typechecking on the new storefront's `bun:test` import; commercial-web, domain and postgres-domain passed. Fix tests to use node:test/assert; add exact official distribution status link only to downloads page and list Linux. Six targeted tests and independent nine-page build passed. Commit eb8838a. Android 46461007676 failed external Foojay Gradle plugin resolution (iOS unsigned QA succeeded); add one bounded retry on that exact resolution failure without changing plugin versions/repositories or signing (c66d744). Windows independent QA succeeded, macOS cancelled in 46461007426. Existing GitHub prerelease holds debug APK only; not commercial.
- Add deterministic offline distribution preview boundary tests to commercial-web CI and read-only HTTPS verifier (192d56c). Both local regression tests and public endpoint verification passed: normal DNS resolution, TLS, exact empty manifest, no-store, hidden unpublished paths, denied POST. Existing API/web active. Latest full release/security/native workflow runs queued; no deployment of changed storefront, no signing or commercial publication. Next: exact-SHA CI evidence, inspect native outcomes and prepare signed commercial publication only after acceptance, separate permanent demo HTTPS route and commercial storefront cutover.

- 2026-11-30: Release verification 46501980802, independent mobile binaries 46501980771, native QA 46501980648 and desktop QA 46501980591 all succeeded for 75fc49b. Commercial security 46501980761 dependency audit failed; secret-history passed. Downloaded exact CI static storefront artifact and verified SHA256. Created only the permanent demo DNS record via scoped Cloudflare API; initial create outcome unresolved, independent read subsequently confirmed one matching proxied A record and authoritative DNS resolution. Issued Let's Encrypt certificate for demo and installed scoped renewal hook. Dedicated demo HTTPS Nginx host preserves synthetic read-only boundary and explicit host/SNI checks. Verified landing/plans 200, payment GET/POST 503, loan mutation POST 405 through origin and Cloudflare. Switched main product domain to exact CI static storefront, with rollback backup and /demo redirect; five package pages, downloads, account, CSS all 200 through origin and edge; API GET 503 and POST 405. No live checkout or onboarding. Existing synthetic API/web runtime remains active at prior verified release, no database changes. Distribution manifest stays empty. Updated native QA origin defaults (independent mobile/desktop, Capacitor, shell), commercial demo page and architecture docs; previously installed QA builds using old domain require replacement, fresh native artifact CI pending. Next: verified QA client replacement and commercial security acceptance, signed release publication, institution lifecycle and activation gates. Do not present static storefront or QA installers as production acceptance.

### UI document and dependency acceptance checkpoint (2026-11-30)
- Sample receipt/payslip/document printing and PDF export implemented at 39e0364; release verification 46521271660 failed responsive notification geometry, so no deployment authorized. Notification drawer now uses a body portal and geometry regression waits for the actual slide-in transform to settle (d28d6e4). Existing print/PDF assertions retained. Exact-SHA release verification 46523859069 remains in progress; native bundle check passed, independent binaries queued. Keep prior verified preview deployed until replacement succeeds.
- Reviewed dependency usage, removed four unused direct web dependencies and refreshed three direct packages within their existing major versions. Candidate lockfile regenerated without lifecycle scripts; commercial audit still rejects high-severity advisories. Do not weaken acceptance or publish detailed findings. Full build and browser checks required. All 38 control-plane JavaScript tests passed. Next unblocked work: verify exact-SHA CI, continue targeted dependency remediation and isolated provisioning/reporting acceptance; keep live payments, commercial licensing and real KYC disabled pending independent evidence.

### Verified preview deployment and identity boundary (2026-11-30)
- Release verification 46524264492 passed for 5d10e44, including responsive notification geometry and scoped sample payslip PDF/print tests. SHA-256 verified both runtime artifacts, independently backed up and verified all 37 original SQLite tables, deployed exact runtime with rollback protection, verified API health and public HTTPS manual, payment 503 and loan POST 405. All original database values preserved. No schema change. Independent native bundle and desktop QA succeeded; mobile binary workflow was still in progress at inspection. Commercial audit remains failed; no commercial authorization or distribution publication.
- Retire legacy simulated identity endpoints in every environment, reject before parsing any personal data, no cache or identity approval. Replace customer/agent identity-capture forms with readiness notices and remove simulated verification claims from these flows. Five direct handler tests passed; add responsive browser regression. Git history retains prior UI for future authorized provider integration, but real identity capture, consent, encrypted evidence, provider verification and independent case review remain open. Other sample portal classifications still require audit. No provider credential use or production identity processing.

### Recorded journal period arithmetic (2026-11-30)
- Add authenticated read-only journal trial-balance evidence by Ghana calendar date, exact stored account labels and integer pesewas, opening net recorded movement, period debits/credits and closing net. Include both original and reversal entries. Validate every entry, reject duplicate/invalid/unbalanced evidence and reject histories above the explicit 2,000-entry bound rather than silently reporting a partial total. No approved account mapping, independently verified opening balances, period lock, reconciliation or financial statement authority. Three arithmetic tests passed locally; domain permission/date and responsive populated report checks added to CI.
- Accountant ledger sync replaces the recent list rather than merging synthetic and server entries; clears stale list on failure, removes local journal posting/reversal fallbacks and persists only navigation. Retain proposed chart and sample statements separately. Type/build and integrated SQLite/PostgreSQL/browser CI required before deploying. Next: scalable complete journal reports, approved chart mapping, source-linked posting and period controls. Previous 5d10e44 preview remains verified; native mobile binary workflow 46524264385 also passed. Commercial security still blocked.

### Bounded journal snapshot and arithmetic export checkpoint (2026-11-30)
- Previous KYC release 40cc04b passed complete release verification 46527468866. Downloaded exact SHA artifacts, checked checksums, backed up existing preview database, deployed with rollback protection and verified 37 original tables with exact values preserved. API and web active; public manual 200, payments and KYC 503, loan mutation 405. No schema migration or commercial authorization.
- Replace single 2,000-entry read with cursor batches of 250 under one serializable snapshot, independently counting and checking all pages including the final empty page; cap at 20,000 entries, 2,000 stored account labels and six-second transaction timeout. Reject duplicates, missing pages, count discrepancies and incomplete history; no partial report. Unit test matches complete 2,251-entry fixture arithmetic. Production-sized real database load and concurrency testing remain outstanding.
- Add exact integer-to-cedi formatting and scoped arithmetic CSV download including period, totals, limitations and explicit non-certified status; neutralize spreadsheet formulas in stored labels, preserve signed numeric amounts. Seven targeted arithmetic/export tests passed; browser download fixture added. Full CI pending. Continue with approved chart, authoritative opening balances, source-linked posting and period locking; no unverified live financial operations.

### Distribution centre checkpoint (2026-11-30)
- User screenshot of the empty commercial manifest confirmed against public HTTPS. Distribution boundary checker passed: valid TLS, exact empty inventory, no-store, unpublished paths and unrelated updates denied, POST denied. Independent QA desktop NSIS/DMG and Android APK/unsigned iOS IPA artifacts exist (fb179bf), but remain QA-only. No production signing, publication or device activation acceptance.
- Add human-facing static download centre, five unavailable platform tiles, exact demo/product/manifest links and separate CI artifact; commercial storefront now links to centre instead of raw JSON. Seven local landing/storefront/boundary tests passed; deploy only after artifact verification. Preserve the existing commercial manifest until actual signed release and security gates pass.

- Distribution landing and storefront link deployed from verified static artifacts 943bec5, CI commercial-web job 46530287508. Public landing HTML/CSS exact checksums matched, storefront link confirmed, TLS/empty manifest/no-store/404/405 boundary checks passed. nginx config backed up; corrected unsupported systemd reload and file alias issue with native reload and exact allowlisted root/try_files. No binaries exposed. Existing demo 4459aa6 remains active.

### Account mapping coverage and release checkpoint
- Distribution icons deployed from verified static artifact 3888ec9 (46532660202); public checksums matched and empty commercial manifest preserved. Latest full release verification, mobile QA and native source checks passed. Windows installer QA failed at an upstream bundle checksum check; reran failed job with checksum enforcement unchanged. macOS job passed. No commercial publication.
- Add exact stored-account-to-proposed-catalog coverage to the existing serializable journal snapshot. Distinguish canonical labels, explicitly enumerated legacy aliases, known-code/name conflicts and unknown labels; reject duplicate catalog identifiers and stored labels. No automatic classification from an account-code prefix, balance merging or historical journal rewrite. Accountant can expand each label's review outcome. Eleven catalog, arithmetic, mapping and export tests passed; SQLite/PostgreSQL permission regression and populated browser fixture added. Full release acceptance pending. Commercial catalog approval and authoritative opening balances still outstanding.

### Account-class reporting checkpoint
- Mapping release 5a6fd6f: SQLite, PostgreSQL, commercial-web, native, mobile and desktop QA passed; browser regression failed because the same fixture label appeared in the table and collapsed mapping review. Scoped assertions to table cells and expanded review elements (ce1889a); rerun full gate. Latest desktop build supersedes earlier upstream hash-mismatch failures without weakening checksum verification.
- Compute provisional opening, debit, credit and closing movements by asset, liability, equity, income and expense classes from exact journal evidence. Preserve unresolved balances in a distinct unclassified category and reconcile all groups; distinguish empty, partial and complete candidate coverage. UI shows class breakdown and explicit limitations. Nine targeted tests passed; integrated domain and browser tests added. No profit, cash flow, approved opening balance, ledger rewrite or period closing inferred. Full CI required before deployment; commercial security remains blocked.

### Subscription integrations — Variety Groceries reference
- Inspected exact Variety Groceries revision aa0b89f and adapted the hosted Hubtel checkout/status contract, SMS provider acceptance, HMAC-bound OTP primitives, and sendmail email transport into separate control-plane modules. Four fixture tests passed; CI wired. No real provider calls, credential reuse or activation. Local MTA binary present; sender and delivery acceptance not verified. Durable subscription attempt/OTP/alert storage, authorized configuration, live callback/status service and customer-facing checkout UAT remain open. Remote command tool denied the proposed SQL migration twice, so no migration was applied or claimed complete. Dedicated subscription credentials must be provisioned privately before provider testing.

### Subscription evidence and sandbox configuration checkpoint
- Prior provider-adapter release 0647650: full release verification 46539859179 and independent desktop/mobile/native QA passed; commercial security remains blocked. Earlier accounting release 972ebe9 also passed all release checks. Runtime deployment not changed in this slice.
- Created additive migrations 009/010 for quote-bound once-only checkout claims, exact fixture verification, separate deduplicated alert claims and hashed OTP with expiry, cooldown, attempt and hourly budgets. Authored migration files using the file-editing tool; no live SQL execution. All ten migrations and integrated synthetic ₵399.00 subscription flow passed embedded PostgreSQL rehearsal, including both OTP channels, adapter checkout/status, two alerts, replay denial and activation disabled. 45 control-plane unit tests passed. Real PostgreSQL CI and integrated harness added to release gate. Sandbox credential installer and protected reader added; no credentials entered, real payment or SMS/email dispatched. Remaining: isolated actual sandbox persistence, callback/reconciliation service, account/contact authentication and customer checkout, real provider testing, signed authorization and provisioning. Do not treat fixture evidence as a paid subscription.

- Owner clarified live Hubtel credentials are available, not sandbox. Added separate root-only live configuration installer and explicitly selected live-mode reader with no automatic sandbox fallback. 46 unit tests passed, shell syntax and diff checks passed. Previous release 09cb561 passed all release and independent native/desktop/mobile QA checks; commercial security remains outstanding. No credentials entered or provider calls performed. Live acceptance still depends on dedicated checkout, callback and verification service, bounded authorized test and production security gates.
