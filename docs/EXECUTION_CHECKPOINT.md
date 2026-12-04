# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Active implementation branch: hardening/release-foundation-20261129
Current source head: 6f130d2 (full SHA recorded in GitHub)
Draft integration PR: https://github.com/christianagbotah/susuapp/pull/2
PR #2: open, draft, mergeable; 520+ changed files. Full review remains mandatory.

## CI evidence before current payment changes
- Release verification run 47212929980: all jobs passed.
  - SQLite API build and domain regressions passed.
  - PostgreSQL 16 schema validation/generation, versioned migrations, synthetic fixtures, domain regressions, SQL mutation denial, backup/restore, SQLite-to-PostgreSQL transfer, post-transfer domain regression, institution boundary and control-plane registry all passed.
  - Web tests, control-plane tests, QA package tests, TypeScript check, production build, responsive browser regressions, native shell verification and web artifact packaging passed.
- Commercial security run 47212929730: dependency audit and tracked-history secret scan passed.
- Native mobile binaries run 47212929223: Android QA APK built and signature/package verified; iOS archive/IPA packaged unsigned.
- Independent native client QA run 47212929512: typecheck, tests and export passed.
- Independent desktop QA run 47212929022: Windows NSIS and macOS DMG builds, typechecks, tests and Rust tests passed.
- Current-head GitHub Actions runs remain queued; the earlier green CI does not include the latest payment changes. Do not claim current CI acceptance until new runs finish.

## Source/branch integrity
- Advanced implementation is on `hardening/release-foundation-20261129`; main was the earlier scaffold baseline.
- PR #2 is mergeable but remains draft. Its 520+ file diff requires full review; no automatic merge.
- Latest application source includes payroll accrual journal identity/amount/classification guard and truncate denial migration; PostgreSQL migration and SQL regression passed in the earlier green CI run.
- Public repository: never commit credentials, customer data or sensitive VPS findings.

## VPS staging
- Web, PostgreSQL API and SQLite API artifacts from CI run 47212929980 were downloaded and SHA-256 verified; extracted under immutable versioned paths in `/opt/isusupro-staging/releases/ci-47212929980`.
- Previous smoke test: web on loopback 127.0.0.1:3339 and API on 127.0.0.1:4000 returned expected health/UI responses; unauthenticated profile and susu-group endpoints returned HTTP 401. Those old artifact processes have since been stopped to conserve VPS resources.
- AlmaLinux 9.9 / OpenSSL 3.5.9 requires explicit `PRISMA_QUERY_ENGINE_LIBRARY` pointing to the bundled `libquery_engine-rhel-openssl-3.0.x.so.node`.
- Existing `/var/lib/isusupro-preview/preview.db` was preserved. PostgreSQL runtime is staged but not activated because a dedicated database/migrator/app-role provisioning path is not yet available. No shared database was modified.
- Nginx commercial preview vhost pins `isusupro.lightworldtech.com`; `isusu-origin.lightworldtech.com` has no active server block and mismatched Host/SNI returns 421. No DNS or Nginx changes made.
- Source checkout `/opt/isusupro-staging/source` tracks the active implementation branch; clean after test/build runs.

## Payment / regulated-feature status
- Updated the legacy Next.js Hubtel adapter to current v1 Receive Money, Send MoMo, Send-to-Bank and status endpoints; API ID/API Key auth; account identifiers; GHS decimals; international Ghana MSISDNs; current network codes; unique ClientReference and current bank codes.
- Hubtel sandbox/live and Paystack sandbox/live modes are explicit; Paystack mode must match the key prefix. Legacy live requires production NODE_ENV plus `ISUSU_ENABLE_LEGACY_LIVE_PAYMENTS=1`; never set this flag while legacy routes remain. Provider secrets resolve from environment only; local JSON credential writes are rejected.
- Hubtel callbacks are notifications only: gateway matches ClientReference, queries authenticated provider status, verifies amount before success/refund, keeps Unpaid pending, protects terminal states against duplicate/out-of-order callbacks, and uses a five-minute lost-callback fallback with 30-second check throttling. Ambiguous initiation outcomes remain pending on the same ClientReference.
- Added `docs/integrations/HUBTEL.md`.
- Latest local verification at source head `6f130d2`: 22 Bun tests passed, 0 failed, 71 assertions; gateway bundle build passed.
- Critical remaining gap: payment intents/webhook events remain process-memory in the legacy Next.js layer. Production proxy returns 503 for payment, KYC and AI routes. Keep this fail-closed gate until durable PostgreSQL-backed, authenticated NestJS flows replace it. No provider credentials loaded and no live/sandbox provider request sent.

## Next actions
1. Inspect current-head GitHub Actions runs; they are queued. Fix any typecheck/test/security failures before merging.
2. Review the complete PR #2 diff, including the payment adapter, fail-closed gates and native clients.
3. Implement durable PostgreSQL payment intents/provider events and authenticated NestJS payment endpoints; retain production 503 gate until the replacement is complete.
4. Provision an authorized isolated PostgreSQL staging database with separate migrator and least-privilege runtime roles; test PostgreSQL runtime and startup boundary.
5. Obtain Hubtel sandbox API ID/key and account identifiers through approved secret storage; run real sandbox acceptance for success, failure, timeout, lost, duplicate and out-of-order callbacks.
6. Confirm Hubtel static outbound IPv4 allowlisting, then complete controlled live readiness only after reconciliation, refund, maker-checker and regulatory review.
7. Complete physical Android UAT, Apple signing, backup/restore and institution isolation before a limited real-customer pilot.

## Deployment status
No production deployment, production DB migration, live payment, customer data import or external DNS/Nginx change. The current running staging web/API processes are stopped; only a clean source checkout remains. Latest local tests/build pass, but current-head GitHub Actions remain queued. Earlier green CI is not production certification.
