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

## 2. Install the dedicated metadata control plane

The owner supplied a successful interactive PostgreSQL preflight (all four checks true). Corrected GitHub repository lookup confirms full release verification 46396793140 at commit 46d7888, including PostgreSQL-domain isolation and control-plane migration tests. Commercial security acceptance still fails and remains a separate activation gate.

In the same private root SSH terminal, run:

```sh
cd /root/isusu-review/susuapp
bash control-plane/admin/install-control-plane.sh
```

Press Enter for the default administrator username `postgres`, enter the PostgreSQL administrator password privately, then choose a **new, unique, strong reporting-role password**. Enter that new password twice when `psql` prompts and once more to install the protected reporting credential. No password should be sent in chat. The installer keeps the DBA credential only in a root-private temporary directory under `/run` during installation and removes that temporary file on exit; the reporting credential remains in its protected mode-0600 slot. The installer verifies the exact release evidence before asking for credentials, rejects existing database or role names, and never drops or overwrites objects. If any step fails, stop and reconcile the dedicated objects; do not rerun blindly.

Use `bash control-plane/admin/install-control-plane.sh --check` to verify the pinned release gate without touching PostgreSQL. The installer creates an empty, non-commercial metadata control plane only. It records the migration checksums, restricts the new database and schema, and verifies the reporting identity can read the inventory view but not the base tables or migration evidence. It does not alter access grants or authentication on other databases; global cross-database access of newly created roles must be reviewed by the DBA before commercial operation.

### Manual DBA reference

A DBA must create `isusu_control_owner` as a non-login, non-superuser owner and `isusu_control_plane` with that owner. Disable PUBLIC access to this new database before allowing application connections. Provision a distinct, password-authenticated reporting role with no privileged attributes or role memberships. Apply the exact versioned `control-plane/migrations` SQL files in order to the new database as the dedicated owner, recording the verified source commit and migration checksums. Run `control-plane/admin/grant-report-role.sql` from the new database as an authorized DBA. It verifies the reporter has no unexpected privileges before committing. Do not run these migrations against tenant or shared application databases. Do not alter existing applications' roles or grants.

The protected `/etc/isusupro-control-plane/credentials/reporter.pgpass` file must be created privately with the exact connection tuple documented in `docs/SAAS_ARCHITECTURE.md`. Then `node control-plane/src/write-operator-report.mjs` can generate a private read-only report. No financial records, subscription payments, live DNS changes or commercial activation are authorized by this setup.

## Current gate

Embedded PostgreSQL single-session migration tests 001–008 passed. They are useful evidence but not a substitute for real multi-session PostgreSQL, migration-role, cross-database and release verification. Full release and PostgreSQL-domain CI are confirmed for the pinned migration baseline. The owner completed the DBA preflight; actual installer execution and reporting grants remain outstanding. Do not enable commercial onboarding or financial operations until separate security and provisioning acceptance pass.

## Upgrade an existing eight-migration control plane

Do not rerun the initial installer. Use the exact verified release and source commit from the current execution checkpoint. First run `bash control-plane/admin/upgrade-subscription-control-plane.sh --check <verified-release-run> <commit-sha>` to verify all five matching CI workflows and the fourteen migration source files without connecting to PostgreSQL. A successful source preflight is not database acceptance. Then, from a private interactive root SSH terminal, omit `--check` and enter the authorized DBA username and password only at the prompt. The existing eight migration hashes, dedicated database identity and superuser authority must match. The script creates and checks a private dump before asking for `APPLY 009-014`; it never changes unrelated databases or enables commercial workers. The dump inventory/checksum is not a substitute for a restore drill. If the baseline differs or a backup already exists, stop for DBA reconciliation; do not force or delete the backup.

## Verify the existing 001–014 installation without changes

The source-only command `bash control-plane/admin/verify-installed-migrations.sh --source-only` checks the original bootstrap release, the recorded upgrade release and the exact fourteen source migration files. Without that option, a private interactive authorized DBA connection compares every installed migration path, checksum and source commit with the expected records in a repeatable-read, read-only transaction. The reporter intentionally cannot read these private records. A mismatch stops acceptance; never edit migration evidence to force a pass. This is a provenance check, not physical schema equivalence or a restore drill. No grants, database contents, DNS or financial activation are changed.

## Additive migration 015 — synthetic DNS evidence

After the exact main commit containing migration 015 has passed all five workflows, run `bash control-plane/admin/upgrade-dns-rehearsal.sh --check <verified-release-run> <commit-sha>` in a clean verified checkout. This checks source provenance only. In a private authorized DBA terminal omit `--check` to verify all fourteen existing path/hash/source records, retain a private pre-upgrade dump and apply the additive migration after explicit confirmation. The migration creates only synthetic DNS evidence tables. It does not grant worker privileges, activate tenants, or modify Cloudflare. The existing 001–014 verifier is a baseline-only audit; after applying 015, do not expect that verifier to accept the new fifteen-record state. A checksum and archive inventory are not a restore drill.

## Verify the 015 upgrade and actual pre-upgrade recovery

From a trusted checkout, run `bash control-plane/admin/verify-control-plane-recovery.sh --check` as root to verify the pinned release, expected migration sources and exact private backup archive. This is non-mutating. To verify the actual installed migration history and rehearse restoration, run the same command without `--check` from a private interactive root SSH session. Enter the DBA password privately. The script verifies all 15 live migration records using a read-only transaction, then asks for `RESTORE CONTROL 015` before creating the new dedicated `isusu_control_recovery_015` database. It refuses an existing database, prevents non-superuser connections, restores the pre-upgrade archive in one transaction, verifies all 14 restored migration records and disabled activation, and disables connections to the retained recovery database. It never drops or overwrites an existing database. A failed restore is retained for DBA review; no live tenant, role grants, DNS or financial transaction is changed. This is recovery evidence for this exact backup, not a general disaster recovery certification.
