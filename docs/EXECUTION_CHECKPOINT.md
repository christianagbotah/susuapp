# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Active implementation branch: hardening/release-foundation-20261129
Source commit tested by CI: 3d1399d36ca7b5e4afbd03d65d919a161f41381e
Draft integration PR: https://github.com/christianagbotah/susuapp/pull/2
Current source-only docs commits after tested code: branch checkpoint updates; no application source changed.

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
- Draft PR #2 is unmerged. After synchronizing the backlog/checkpoint files identically on main and the implementation branch, GitHub reports the PR mergeable. Keep draft pending full diff review and release readiness; do not merge or deploy automatically.
- Latest application source commit includes payroll accrual journal identity/amount/classification guard and truncate denial migration; the PostgreSQL migration and SQL regression passed in CI.
- Public repository: never commit credentials, customer data or sensitive VPS findings.

## VPS staging evidence
- Downloaded web and PostgreSQL API artifacts from CI run 47212929980 to `/opt/isusupro-staging/artifacts/ci-47212929980`; both SHA-256 manifests independently verified.
- Extracted to immutable, versioned staging directories under `/opt/isusupro-staging/releases/ci-47212929980`; no prior release was overwritten.
- Web preview is running loopback-only at `127.0.0.1:3339` in explicit preview mode. Smoke tests: home HTTP 200; manual HTTP 200. No public traffic points to this listener and no API is attached.
- PostgreSQL API runtime is staged but not started. It requires a dedicated isolated DB and least-privilege runtime role; no shared DB cluster was changed. An empty isolated PostgreSQL 18 test cluster was initialized and stopped before any role/database or credentials were created.
- Active Nginx commercial preview vhost pins `isusupro.lightworldtech.com` and deliberately returns 421 for mismatched Host/SNI. There is no active Nginx server block for `isusu-origin.lightworldtech.com`. No DNS or Nginx changes were made.
- Shared VPS remains resource-constrained (73% root filesystem; swap previously full). Avoid builds and heavy workloads on the host.

## Next actions
1. Obtain an authorized, isolated iSusuPro staging database/role provisioning path; do not use another application's PostgreSQL cluster or credentials.
2. Apply versioned PostgreSQL migrations with a dedicated migrator role; grant only table DML to the runtime role and prove the application startup boundary.
3. Start API on loopback, run synthetic domain regressions and verify health/login/role permissions; then connect the staged web runtime to that API.
4. Define and verify the intended purpose/Host/SNI mapping for `isusu-origin.lightworldtech.com` before any Nginx or DNS changes.
5. Review PR #2 full diff and security posture. PR is mergeable but remains draft; no automatic merge.
6. Complete physical Android pilot-device acceptance, secure Apple signing, provider contract validation, Ghana regulatory review, backup/restore operations and institution isolation before a limited real-customer pilot.

## Deployment status
No production deployment, production database migration, live payment, real customer data import or external DNS/Nginx change was performed. CI success and loopback web smoke tests are not production certification.
