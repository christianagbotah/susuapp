# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Active implementation branch: hardening/release-foundation-20261129
Current source head: a641c3e30ecb04ea43d72c538a769d45c91e4b7e
Draft integration PR: https://github.com/christianagbotah/susuapp/pull/2
PR #2: open, draft, mergeable; 292 original commits and 509+ changed files. Full review remains mandatory.

## CI evidence before current adapter changes
- Release verification run 47212929980: all jobs passed.
  - SQLite API build and domain regressions passed.
  - PostgreSQL 16 schema validation/generation, versioned migrations, synthetic fixtures, domain regressions, SQL mutation denial, backup/restore, SQLite-to-PostgreSQL transfer, post-transfer domain regression, institution boundary and control-plane registry all passed.
  - Web tests, control-plane tests, QA package tests, TypeScript check, production build, responsive browser regressions, native shell verification and web artifact packaging passed.
- Commercial security run 47212929730: dependency audit and tracked-history secret scan passed.
- Native mobile binaries run 47212929223: Android QA APK built and signature/package verified; iOS archive/IPA packaged unsigned.
- Independent native client QA run 47212929512: typecheck, tests and export passed.
- Independent desktop QA run 47212929022: Windows NSIS and macOS DMG builds, typechecks, tests and Rust tests passed.
- New current-head GitHub Actions runs (release verification 47248510977, security 47248510923, mobile 47248510799, native client 47248510929, desktop 47248510906) are queued. Do not claim the current changes have CI acceptance until they finish.

## Source/branch integrity
- Advanced implementation is on `hardening/release-foundation-20261129`; main was the earlier scaffold baseline.
- PR #2 is mergeable but remains draft. Its large 292-commit / 509+ file diff needs full review; no automatic merge.
- Latest application source includes payroll accrual journal identity/amount/classification guard and truncate denial migration; the PostgreSQL migration and SQL regression passed in the earlier green CI run.
- Public repository: never commit credentials, customer data or sensitive VPS findings.

## VPS staging
- Web, PostgreSQL API and SQLite API artifacts from CI run 47212929980 were downloaded and SHA-256 verified; extracted under immutable versioned paths in `/opt/isusupro-staging/releases/ci-47212929980`.
- Web runtime: loopback-only `127.0.0.1:3339`, home and manual HTTP 200.
- API runtime: loopback-only `127.0.0.1:4000`, development mode against a copied synthetic CI SQLite fixture. Next.js proxy health HTTP 200/database reachable; unauthenticated profile and susu-group endpoints HTTP 401.
- AlmaLinux 9.9 / OpenSSL 3.5.9 requires explicit `PRISMA_QUERY_ENGINE_LIBRARY` pointing to the bundled `libquery_engine-rhel-openssl-3.0.x.so.node`; without it Prisma selected unavailable `rhel-openssl-1.0.x`.
- Existing `/var/lib/isusupro-preview/preview.db` was preserved. PostgreSQL runtime is staged but not activated because a dedicated database/migrator/app-role provisioning path is not yet available. No shared database was modified.
- Nginx commercial preview vhost pins `isusupro.lightworldtech.com`; `isusu-origin.lightworldtech.com` has no active server block and mismatched Host/SNI returns 421. No DNS or Nginx changes made.
- Neither loopback staging listener is publicly routed.

## Payment / regulated-feature status
- Previous Hubtel adapter was incompatible with Hubtel's current v1 contract. It has now been updated on the active branch to current Receive Money, Send MoMo, Send-to-Bank and status endpoints, API ID/API Key auth, account IDs, GHS decimal amounts, international MSISDNs, current channel codes and unique ClientReference.
- Hubtel and Paystack provider modes are explicit (sandbox/live); Paystack key prefix must match the configured mode. Provider credentials are environment-only; local JSON credential writes are rejected.
- Hubtel callbacks are treated as notifications, not proof. The gateway rechecks authenticated provider status by ClientReference and compares provider-confirmed amount before success/refund. Unpaid stays pending; refunded is a distinct terminal state. Inconclusive initiation outcomes stay pending with the same reference. Hubtel status polling follows the 5-minute callback fallback and 30-second retry interval.
- New docs: `docs/integrations/HUBTEL.md`.
- Local verification on VPS source checkout `/opt/isusupro-staging/source` at current head: 13 Bun tests passed (10 Hubtel contract tests + 3 SaaS catalog tests); gateway bundle build passed. Current GitHub Actions runs remain queued.
- Critical remaining gap: Hubtel/Paystack intents and webhook events are still held in process memory in the legacy Next.js layer. Payment routes are blocked with 503 in production; keep this gate. Durable PostgreSQL payment intents/events, authenticated NestJS endpoints, transactional wallet/loan/GL settlement, idempotency, refunds/reversals, maker-checker disbursements, sandbox credentials and Hubtel IP allowlisting are not complete.
- No provider credentials loaded, no live/sandbox provider request sent, no money moved.

## Next actions
1. Wait for and inspect all current-head GitHub Actions runs; fix every typecheck/test/security failure.
2. Review the complete PR #2 diff, including the new payment adapter, the production fail-closed gates and all native clients.
3. Implement durable PostgreSQL payment intents/provider events and authenticated NestJS payment endpoints; retain the production 503 gate until the replacement is complete.
4. Provision an authorized isolated PostgreSQL staging database with separate migrator and least-privilege runtime roles; test the PostgreSQL runtime and startup boundary.
5. Obtain Hubtel sandbox API ID/key and account identifiers through the approved secret store; complete sandbox success/failure/timeout/lost/duplicate/out-of-order callback tests.
6. Confirm Hubtel static outbound IPv4 allowlisting, then complete controlled live readiness only after financial reconciliation, refund, maker-checker and regulatory review.
7. Complete physical Android UAT, Apple signing, backup/restore and institution isolation before a limited real-customer pilot.

## Deployment status
No production deployment, production DB migration, live payment, customer data import or external DNS/Nginx change. Running API/web pair is loopback-only, development-mode and backed by synthetic SQLite data. CI for the latest adapter changes is queued. Earlier green CI is not production certification.
