#!/usr/bin/env bash
# Read-only preflight. The authorized DBA enters their own password interactively.
# This never creates roles/databases or changes authentication settings.
set -euo pipefail
set +x
[[ -t 0 && -t 1 ]] || { echo 'Run in your private interactive SSH terminal.' >&2; exit 1; }
read -r -p 'Authorized PostgreSQL administrator username: ' dba
[[ $dba =~ ^[a-zA-Z_][a-zA-Z0-9_]{0,62}$ ]] || { echo 'Invalid administrator username.' >&2; exit 1; }
# Ignore inherited connection parameters, password files and local psql startup scripts.
env -i PATH=/usr/bin:/bin TERM="${TERM:-dumb}" PGPASSFILE=/dev/null PGCONNECT_TIMEOUT=5 PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000' \
 /usr/bin/psql -X -W -h 127.0.0.1 -p 5432 -U "$dba" -d postgres -v ON_ERROR_STOP=1 -P pager=off <<'SQL'
BEGIN READ ONLY;
SELECT current_setting('server_version_num')::integer >= 150000 AS supported_postgres_version,
       COALESCE((SELECT rolsuper FROM pg_roles WHERE rolname=current_user),false) AS authorized_superuser,
       NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='isusu_control_plane') AS control_plane_database_name_available,
       NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('isusu_control_owner','isusu_control_reporter')) AS initial_role_names_available;
COMMIT;
SQL
printf '\nRead-only preflight finished. No database, role or privilege was changed.\n'
