# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Active implementation branch: hardening/release-foundation-20261129
Application source commit covered by CI: 3d1399d36ca7b5e4afbd03d65d919a161f41381e
Draft integration PR: https://github.com/christianagbotah/susuapp/pull/2
Current PR status: open, draft, mergeable; 292 commits, 509 changed files. Keep draft for full diff review.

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
- Draft PR #2 is now mergeable after synchronizing the backlog/checkpoint docs on main and implementation branch. It is still 292 commits / 509 files with a large diff; do not merge automatically. Full diff review and required reviewer acceptance remain.
- Latest application source commit includes payroll accrual journal identity/amount/classification guard and truncate denial migration; PostgreSQL migration and SQL regression passed in CI.
- Public repository: never commit credentials, customer data or sensitive VPS findings.

## Verified VPS artifacts and local runtime
- Web, PostgreSQL API, and SQLite API CI artifacts from run 47212929980 were downloaded to `/opt/isusupro-staging/artifacts/ci-47212929980`; all corresponding SHA-256 manifests verified.
- Extracted immutable runtime copies under `/opt/isusupro-staging/releases/ci-47212929980`. The existing `/var/lib/isusupro-preview/preview.db` was not replaced; its checksum differs from the CI fixture.
- Web runtime: loopback-only `127.0.0.1:3339`, home and manual HTTP 200.
- API runtime: loopback-only `127.0.0.1:4000`, development mode against a copied synthetic CI SQLite fixture. API health through the Next.js proxy returned HTTP 200 and database reachable; unauthenticated profile and susu-group endpoints returned HTTP 401.
- AlmaLinux 9.9 / OpenSSL 3.5.9 initially caused Prisma to select an unavailable `rhel-openssl-1.0.x` engine. Setting `PRISMA_QUERY_ENGINE_LIBRARY` to the bundled `libquery_engine-rhel-openssl-3.0.x.so.node` fixed API startup. Both SQLite and PostgreSQL artifacts contain this RHEL OpenSSL 3 engine. Add the explicit path (through the immutable release's current symlink) to the future service environment.
- PostgreSQL API artifact is staged but not activated. Production startup guard requires a dedicated per-instance database and least-privilege app role; no shared database cluster was modified. The isolated PG18 feasibility cluster was stopped before role/database provisioning.
- Nginx commercial preview vhost pins `isusupro.lightworldtech.com` and deliberately returns 421 for mismatched Host/SNI. There is no active Nginx server block for `isusu-origin.lightworldtech.com`. No DNS or Nginx changes were made.
- Existing public storefront/demo remains separate from loopback staging. Neither staging listener is publicly routed.

## Next actions
1. Complete full PR #2 review (292 commits / 509 files), especially backend financial mutation controls, native app API wiring, and removed local/demo fallbacks. Preserve fail-closed money controls.
2. Establish an authorized isolated PostgreSQL staging provisioning path; do not use another application's PostgreSQL cluster or credentials.
3. Apply migrations with a dedicated migrator role; grant only table DML to the runtime role and prove the PostgreSQL startup boundary.
4. Start the PostgreSQL API on loopback, run synthetic domain regressions, and connect the staged web runtime to it.
5. Define the intended purpose and Host/SNI mapping for `isusu-origin.lightworldtech.com` before any Nginx or DNS changes.
6. Complete physical Android pilot-device acceptance, Apple signing, provider contract validation, Ghana regulatory review, backup/restore operations and institution isolation before a limited real-customer pilot.

## Deployment status
No production deployment, production database migration, live payment, real customer data import or external DNS/Nginx change was performed. The currently running API/web pair is loopback-only, development-mode, and backed by synthetic SQLite data. CI success is not production certification.
