# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Active implementation branch: hardening/release-foundation-20261129
Current branch head: 1aab535db6d139ce271571046ad92eecfe8bfa36
Latest application-code head: 6f130d270b153747fbfae3db3531155ed023124b
Draft integration PR: https://github.com/christianagbotah/susuapp/pull/2
PR #2: open, draft, mergeable; 520+ changed files. Full review remains mandatory.

## CI evidence before current payment changes
- Release verification run 47212929980: all jobs passed.
  - SQLite API build and domain regressions passed.
  - PostgreSQL 16 schema validation/generation, versioned migrations, synthetic fixtures, domain regressions, SQL mutation denial, backup/restore, SQLite-to-PostgreSQL transfer, post-transfer domain regression, institution boundary and control-plane registry all passed.
  - Web tests, control-plane tests, QA package tests, TypeScript check, production build, responsive browser regressions, native shell verification and web artifact packaging passed.
- Commercial security run 47212929730: dependency audit and tracked-history secret scan passed on the earlier source head.
- Native mobile binaries run 47212929223: Android QA APK built and signature/package verified; iOS archive/IPA packaged unsigned.
- Independent native client QA run 47212929512: typecheck, tests and export passed.
- Independent desktop QA run 47212929022: Windows NSIS and macOS DMG builds, typechecks, tests and Rust tests passed.
- Current-head release/security/mobile/native/desktop runs are being refreshed after the payment changes and exact Gitleaks allowlist; do not claim current CI acceptance until the latest branch-head runs finish.

## Source/branch integrity
- Advanced implementation is on `hardening/release-foundation-20261129`; main was the earlier scaffold baseline.
- PR #2 is mergeable but remains draft. Its 520+ file diff requires full review; no automatic merge.
- Latest application source includes payroll accrual journal identity/amount/classification guard and truncate denial migration; PostgreSQL migration and SQL regression passed in the earlier green CI run.
- Public repository: never commit credentials, customer data or sensitive VPS findings.

## VPS staging
- Web, PostgreSQL API and SQLite API artifacts from CI run 47212929980 were downloaded and SHA-256 verified; extracted under immutable versioned paths in `/opt/isusupro-staging/releases/ci-47212929980`.
- Previous smoke test: web on loopback 127.0.0.1:3339 and API on loopback 127.0.0.1:4000 returned expected health/UI responses; unauthenticated profile and susu-group endpoints returned HTTP 401. Those old artifact processes have been stopped to conserve VPS resources.
- AlmaLinux 9.9 / OpenSSL 3.5.9 requires explicit `PRISMA_QUERY_ENGINE_LIBRARY` pointing to the bundled `libquery_engine-rhel-openssl-3.0.x.so.node`.
- Existing `/var/lib/isusupro-preview/preview.db` was preserved. PostgreSQL runtime is staged but not activated because a dedicated database/migrator/app-role provisioning path is not yet available. No shared database was modified.
- Nginx commercial preview vhost pins `isusupro.lightworldtech.com`; `isusu-origin.lightworldtech.com` has no active server block and mismatched Host/SNI returns 421. No DNS or Nginx changes made.
- Source checkout `/opt/isusupro-staging/source` is full-history, tracks the implementation branch, and is clean after test/security runs.

## Payment / regulated-feature status
- Updated the legacy Next.js Hubtel adapter to current v1 Receive Money, Send MoMo, Send-to-Bank and status endpoints; provider server-to-server Basic auth; separate collection/payout account identifiers; GHS decimals; international Ghana MSISDNs; current network codes; unique ClientReference and current bank codes.
- Hubtel sandbox/live and Paystack sandbox/live modes are explicit; Paystack mode must match the key prefix. Legacy live requires production NODE_ENV plus `ISUSU_ENABLE_LEGACY_LIVE_PAYMENTS=1`; never set this flag while legacy routes remain. Provider secrets resolve from environment only; local JSON credential writes are rejected.
- Hubtel callbacks are notifications only: gateway matches ClientReference, queries authenticated provider status, verifies amount before success/refund, keeps Unpaid pending, protects terminal states against duplicate/out-of-order callbacks, and uses a five-minute lost-callback fallback with 30-second check throttling. Ambiguous initiation outcomes remain pending on the same ClientReference.
- Added `docs/integrations/HUBTEL.md`.
- Local verification at application-code head `6f130d270b153747fbfae3db3531155ed023124b`: 22 Bun tests passed, 0 failed, 71 assertions; gateway bundle build passed.
- Critical remaining gap: payment intents/webhook events remain process-memory in the legacy Next.js layer. Production proxy returns 503 for payment, KYC and AI routes. Keep this fail-closed gate until durable PostgreSQL-backed, authenticated NestJS flows replace it. No provider credentials loaded and no live/sandbox payment request sent.

## Security scan
- Gitleaks 8.30.1 initially reported one `generic-api-key` false positive in backlog prose. The exact match was reviewed with redaction and contained no credential value.
- Added a fingerprint-specific allowlist constrained to the exact commit, path and line-text regex; rewrote the current wording. The same narrow config is on main and the implementation branch.
- Full-history Gitleaks scan on the updated branch: exit 0, no findings. Dependency audit had passed in the earlier security run. Latest GitHub Actions security run is still required.

## Next actions
1. Inspect latest branch-head GitHub Actions runs; they were queued while older obsolete runs were cancelled. Fix any typecheck/test/security failures before merging.
2. Review the complete PR #2 diff, including the payment adapter, fail-closed gates and native clients.
3. Implement durable PostgreSQL payment intents/provider events and authenticated NestJS payment endpoints; retain production 503 gate until the replacement is complete.
4. Provision an authorized isolated PostgreSQL staging database with separate migrator and least-privilege runtime roles; test PostgreSQL runtime and startup boundary.
5. Obtain Hubtel sandbox API ID/key and account identifiers through approved secret storage; run real sandbox acceptance for success, failure, timeout, lost, duplicate and out-of-order callbacks.
6. Confirm Hubtel static outbound IPv4 allowlisting, then complete controlled live readiness only after reconciliation, refund, maker-checker and regulatory review.
7. Complete physical Android UAT, Apple signing, backup/restore and institution isolation before a limited real-customer pilot.

## Deployment status
No production deployment, production DB migration, live payment, customer data import or external DNS/Nginx change. Current staging web/API processes are stopped; only a clean full-history source checkout remains. Latest local tests/build and full-history secret scan pass, but current-head GitHub Actions remain pending. Earlier green CI is not production certification.
