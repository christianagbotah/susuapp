# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Active implementation branch: hardening/release-foundation-20261129
Active branch head: 3d1399d36ca7b5e4afbd03d65d919a161f41381e
Default branch main at start of reconciliation: 81cbc8353cbb65095b28d4f323cb114d589b0787
Draft integration PR: https://github.com/christianagbotah/susuapp/pull/2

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
- The advanced implementation and CI evidence are on `hardening/release-foundation-20261129`, not the default branch snapshot that was initially inspected.
- Draft PR #2 remains unmerged and is reported as non-mergeable due to documentation divergence after main received two checkpoint commits. The backlog has now been synchronized on main and the implementation branch to remove that avoidable docs conflict; recheck PR mergeability and CI after sync.
- Do not deploy from main until the implementation branch is reviewed and integrated.
- Latest branch commit includes payroll accrual journal identity/amount/classification guard and truncate denial migration; PostgreSQL migration/SQL regression passed in the CI run above.
- Public repository: never commit credentials, customer data or sensitive VPS findings.

## Runtime and deployment observations
- Shared VPS: root filesystem 313 GiB total, 226 GiB used (73%); RAM 15 GiB with about 4.7 GiB available; 3 GiB swap fully used. Avoid builds and heavy workloads on the shared host.
- Existing demo URL https://isusupro.lightworldtech.com/ returned HTTP 200.
- Commercial origin URL https://isusu-origin.lightworldtech.com/ returned HTTP 421; SNI/vhost routing still needs investigation.
- An older preview release exists under /opt/isusupro-preview. No clean iSusuPro source checkout was found in the initially checked application paths.
- No production database migration, production payment, or release deployment was performed.

## Next actions
1. Re-fetch PR #2 and verify that main/branch documentation synchronization makes the PR mergeable; confirm required CI statuses remain green.
2. Review the full PR diff and resolve any remaining conflicts without force-pushing or discarding branch history.
3. Verify CI artifacts and SHA-256 manifests, then prepare a separate staging deployment with an isolated database and verified rollback.
4. Investigate commercial origin HTTP 421 with SNI-aware vhost checks; do not alter shared Nginx or DNS blindly.
5. Run staging smoke tests and physical Android pilot-device acceptance; secure Apple signing separately for installable iOS builds.
6. Complete live provider contract validation, Ghana regulatory review, backup/restore operations and institution isolation before a limited real-customer pilot.
