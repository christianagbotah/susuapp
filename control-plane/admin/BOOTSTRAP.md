# One-time authorized PostgreSQL setup

The iSusuPro demo uses its own synthetic SQLite database. The commercial SaaS control plane must be independent of every financial institution, even where they share a PostgreSQL server. The dedicated database is `isusu_control_plane`; proposed owner and read-only reporter identities are `isusu_control_owner` and `isusu_control_reporter`. Tenant databases are `isusupro_<institution_code>`.

## 1. Verify access without making changes

From a private VPS SSH session, run:

```sh
cd /root/isusu-review/susuapp
bash control-plane/admin/check-dba-access.sh
```

Enter an authorized PostgreSQL administrator username and the corresponding database password when `psql` asks. This is not necessarily the Linux root password. No password is included in the command, environment, source or report. All checks are read-only and the output contains four booleans. If login fails, contact the administrator of the existing PostgreSQL service. Do not change shared authentication, borrow application credentials or repeatedly try passwords.

The initial supported configuration requires PostgreSQL 15 or later, an authorized administrator, and unused dedicated names. Existing names require a manual ownership/migration reconciliation rather than overwrite. This preflight only establishes access and availability; it does not create anything.

## 2. Provision only after full PostgreSQL CI acceptance

A DBA must create `isusu_control_owner` as a non-login, non-superuser owner and `isusu_control_plane` with that owner. Disable PUBLIC access to this new database before allowing application connections. Provision a distinct, password-authenticated reporting role with no privileged attributes or role memberships. Apply the exact versioned `control-plane/migrations` SQL files in order to the new database as the dedicated owner, recording the verified source commit and migration checksums. Run `control-plane/admin/grant-report-role.sql` from the new database as an authorized DBA. It verifies the reporter has no unexpected privileges before committing. Do not run these migrations against tenant or shared application databases. Do not alter existing applications' roles or grants.

The protected `/etc/isusupro-control-plane/credentials/reporter.pgpass` file must be created privately with the exact connection tuple documented in `docs/SAAS_ARCHITECTURE.md`. Then `node control-plane/src/write-operator-report.mjs` can generate a private read-only report. No financial records, subscription payments, live DNS changes or commercial activation are authorized by this setup.

## Current gate

Embedded PostgreSQL single-session migration tests 001–008 passed. They are useful evidence but not a substitute for real multi-session PostgreSQL, migration-role, cross-database and release verification. GitHub Actions API access remains unavailable. Do not apply an unverified production migration or enable public onboarding. The actual DBA preflight and grant application have not been executed.
