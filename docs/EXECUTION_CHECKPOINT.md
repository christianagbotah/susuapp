# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Active implementation branch: hardening/release-foundation-20261129
Application source commit covered by CI: 3d1399d36ca7b5e4afbd03d65d919a161f41381e
Draft integration PR: https://github.com/christianagbotah/susuapp/pull/2
PR #2: open, draft, mergeable; 292 commits and 509 changed files. Full review remains mandatory.

## Verified CI evidence
- Release verification run 47212929980: all jobs passed.
  - SQLite API build and domain regressions passed.
  - PostgreSQL 16 schema validation/generation, versioned migrations, synthetic fixtures, domain regressions, SQL mutation denial, backup/restore, SQLite-to-PostgreSQL transfer, post-transfer domain regression, institution boundary and control-plane registry all passed.
  - Web tests, control-plane tests, QA package tests, TypeScript check, production build, responsive browser regressions, native shell verification and web artifact packaging passed.
- Commercial security run 47212929730: dependency audit and tracked-history secret scan passed.
- Native mobile binaries run 47212929223: Android QA APK built and signature/package verified; iOS archive/IPA packaged unsigned (not installable without Apple signing).
- Independent native client QA run 47212929512: typecheck, tests and export passed.
- Independent desktop QA run 47212929022: Windows NSIS and macOS DMG builds, typechecks, tests and Rust tests passed.

## Source/branch integrity
- Advanced implementation is on `hardening/release-foundation-20261129`; default branch main was the earlier scaffold baseline.
- PR #2 is mergeable after synchronizing docs but remains draft. Its 292 commits / 509 changed files require full diff review; no automatic merge.
- Latest application source includes payroll accrual journal identity/amount/classification guard and truncate denial migration; PostgreSQL migration and SQL regression passed in CI.
- Public repository: never commit credentials, customer data or sensitive VPS findings.

## VPS staging
- Web, PostgreSQL API and SQLite API artifacts from CI run 47212929980 were downloaded and SHA-256 verified; extracted under immutable versioned paths in `/opt/isusupro-staging/releases/ci-47212929980`.
- Web runtime: loopback-only `127.0.0.1:3339`, home and manual HTTP 200.
- API runtime: loopback-only `127.0.0.1:4000`, development mode against a copied synthetic CI SQLite fixture. Next.js proxy health HTTP 200/database reachable; unauthenticated profile and susu-group endpoints HTTP 401.
- AlmaLinux 9.9 / OpenSSL 3.5.9 requires explicit `PRISMA_QUERY_ENGINE_LIBRARY` pointing to the bundled `libquery_engine-rhel-openssl-3.0.x.so.node`; without it Prisma selected unavailable `rhel-openssl-1.0.x`.
- Existing `/var/lib/isusupro-preview/preview.db` checksum differs from CI fixture and was preserved. PostgreSQL runtime is staged but not activated because a dedicated DB/migrator/app role provisioning path is not yet available. No shared database was modified.
- Nginx commercial preview vhost pins `isusupro.lightworldtech.com`; `isusu-origin.lightworldtech.com` has no active server block and mismatched Host/SNI is rejected with 421. No DNS/Nginx changes made.
- No public traffic points to either staging listener.

## Payment / regulated-feature findings
- Hubtel and Paystack adapters are currently in the Next.js layer. Payment intents and webhook events use process-memory maps, so records disappear on restart and there is no durable webhook dedupe.
- Payment endpoints do not independently enforce NestJS role guards. Production `src/proxy.ts` blocks `/api/payments`, `/api/kyc` and `/api/ai` with 503; payment config endpoint also returns 503. Keep these gates until secure server-side replacements are implemented.
- Legacy payment configuration can write credentials to a local JSON file; this is not approved production secret storage. No provider credentials were loaded or used.
- Required payment work: durable PostgreSQL intents/events, idempotency, role-guarded NestJS endpoints, verified callbacks + provider re-check, transactional wallet/loan/GL settlement, audit, refunds/reversals, maker-checker disbursement, provider sandbox acceptance and web/native integration.
- Local `GET /api/payments/config` returned HTTP 503 as designed. No payment request or real money movement occurred.

## Next actions
1. Full review PR #2, including payment/KYC/AI fail-closed gates and all 509 changed files.
2. Implement durable, authenticated NestJS payment intents and provider-event dedupe; keep legacy Next.js routes disabled until migrated.
3. Obtain a safe isolated PostgreSQL staging DB/role provisioning path; run the PostgreSQL runtime under its least-privilege app role.
4. Add provider sandbox credentials through an approved secret store, then complete Hubtel/Paystack callback, settlement, reconciliation, refund and maker-checker tests.
5. Complete physical Android UAT, Apple signing, Ghana regulatory review, backup/restore and tenant isolation before limited pilot.

## Deployment status
No production deployment, production DB migration, live payment, customer data import or external DNS/Nginx change. Running API/web pair is loopback-only, development-mode and backed by synthetic SQLite data. CI success is not production certification.
