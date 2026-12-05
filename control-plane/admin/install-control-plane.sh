#!/usr/bin/env bash
# One-time private operator bootstrap. Never run with a logged terminal or shell tracing.
set -euo pipefail
set +x
umask 077
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
repo=christianagbotah/susuapp
run=46396793140
verified=46d7888b47b9d337968831935f41c7af9eb32f47
# Verify actual CI, not a handwritten status marker. Only the CI-verified SQL tree is applied.
[[ $(gh run view "$run" -R "$repo" --json conclusion,headSha,name --jq '.conclusion+":"+.headSha+":"+.name') == "success:$verified:Release verification" ]] || { echo 'Verified release evidence unavailable.' >&2; exit 1; }
[[ $(gh run view "$run" -R "$repo" --json jobs --jq '[.jobs[]|select(.name=="postgres-domain" and .conclusion=="success")]|length') == 1 ]] || { echo 'PostgreSQL CI did not pass.' >&2; exit 1; }
git diff --quiet "$verified" -- control-plane/migrations control-plane/admin/grant-report-role.sql || { echo 'Migration tree differs from verified release.' >&2; exit 1; }
mapfile -t migrations < <(git ls-tree -r --name-only "$verified" -- control-plane/migrations | grep -E '^control-plane/migrations/[0-9]{3}_[a-z_]+\.sql$')
[[ ${#migrations[@]} == 8 ]] || { echo 'Unexpected verified migration inventory.' >&2; exit 1; }
echo "Verified release $verified, PostgreSQL CI $run, ${#migrations[@]} migrations. Commercial activation stays disabled."
if [[ ${1:-} == --check ]]; then exit 0; fi
[[ $# == 0 && $EUID == 0 && -t 0 && -t 1 ]] || { echo 'Run as root in your private interactive SSH terminal.' >&2; exit 1; }
cred=/etc/isusupro-control-plane/credentials
[[ -d $cred && ! -L $cred && $(stat -c '%u:%a' "$cred") == 0:700 ]] || { echo 'Protected credential directory unavailable.' >&2; exit 1; }
[[ ! -e $cred/reporter.pgpass && ! -L $cred/reporter.pgpass ]] || { echo 'Reporting credential already exists; reconcile before proceeding.' >&2; exit 1; }
exec 9>/run/lock/isusupro-control-bootstrap.lock
flock -n 9 || { echo 'Another bootstrap is running.' >&2; exit 1; }
tmp=$(mktemp -d /run/isusu-bootstrap.XXXXXX)
cleanup(){ rm -f -- "$tmp/dba.pgpass" "$tmp/reporter.pgpass" "$tmp/migrations.sql" "$tmp/grant.sql"; rmdir -- "$tmp"; }
trap cleanup EXIT
trap 'echo "Bootstrap stopped. Any created dedicated objects are retained for DBA reconciliation. No automatic deletion or retry." >&2' ERR
read -r -p 'Authorized PostgreSQL administrator [postgres]: ' dba
dba=${dba:-postgres}
[[ $dba =~ ^[a-zA-Z_][a-zA-Z0-9_]{0,62}$ ]] || { echo 'Invalid DBA username.' >&2; exit 1; }
read -r -s -p 'PostgreSQL administrator password: ' pw; printf '\n'
[[ -n $pw ]] || exit 1
escape_pgpass(){ local s=$1; s=${s//\\/\\\\}; s=${s//:/\\:}; printf '%s' "$s"; }
{ printf '127.0.0.1:5432:postgres:%s:' "$dba"; escape_pgpass "$pw"; printf '\n127.0.0.1:5432:isusu_control_plane:%s:' "$dba"; escape_pgpass "$pw"; printf '\n'; } > "$tmp/dba.pgpass"
unset pw
admin(){ local db=$1; shift; env -i PATH=/usr/bin:/bin TERM="${TERM:-dumb}" PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c statement_timeout=60000 -c lock_timeout=10000' /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U "$dba" -d "$db" -v ON_ERROR_STOP=1 -P pager=off "$@"; }
# Recheck names under an advisory lock. Database creation is not transactional; never overwrite existing objects.
admin postgres <<'SQL'
SELECT pg_advisory_lock(183741,501);
DO $$ BEGIN
 IF current_setting('server_version_num')::int < 150000 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper) THEN RAISE EXCEPTION 'Authorized PostgreSQL 15+ superuser required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_database WHERE datname='isusu_control_plane') OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('isusu_control_owner','isusu_control_reporter')) THEN RAISE EXCEPTION 'Dedicated names already exist; reconcile manually'; END IF;
END $$;
BEGIN;
CREATE ROLE isusu_control_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
CREATE ROLE isusu_control_reporter NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
COMMIT;
CREATE DATABASE isusu_control_plane OWNER isusu_control_owner TEMPLATE template0 ALLOW_CONNECTIONS false;
REVOKE ALL ON DATABASE isusu_control_plane FROM PUBLIC;
ALTER DATABASE isusu_control_plane ALLOW_CONNECTIONS true;
SELECT pg_advisory_unlock(183741,501);
SQL
# Apply all eight migrations atomically as the dedicated non-login owner; record hashes.
{
 printf 'BEGIN;\nSET LOCAL ROLE isusu_control_owner;\nREVOKE ALL ON SCHEMA public FROM PUBLIC;\n'
 printf 'CREATE TABLE control_plane_migration_evidence (path text PRIMARY KEY, sha256 text NOT NULL, source_commit text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());\n'
 for path in "${migrations[@]}"; do
  git show "$verified:$path"; printf '\n'
  hash=$(git show "$verified:$path" | sha256sum | cut -d' ' -f1)
  printf "INSERT INTO control_plane_migration_evidence(path,sha256,source_commit) VALUES('%s','%s','%s');\n" "$path" "$hash" "$verified"
 done
 printf 'COMMIT;\n'
} > "$tmp/migrations.sql"
admin isusu_control_plane -f "$tmp/migrations.sql"
# Use psql's interactive password facility (no plaintext in SQL/history). Choose a unique strong reporter password.
printf '\nSet a NEW unique reporting-role password (not your DBA password). psql asks twice.\n'
admin isusu_control_plane -c '\password isusu_control_reporter'
admin isusu_control_plane -c 'ALTER ROLE isusu_control_reporter LOGIN'
git show "$verified:control-plane/admin/grant-report-role.sql" > "$tmp/grant.sql"
admin isusu_control_plane -f "$tmp/grant.sql"
read -r -s -p 'Re-enter the new reporting-role password for the protected connection file: ' pw; printf '\n'
[[ -n $pw ]] || exit 1
{ printf '127.0.0.1:5432:isusu_control_plane:isusu_control_reporter:'; escape_pgpass "$pw"; printf '\n'; } > "$tmp/reporter.pgpass"
unset pw
reporter(){ env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/reporter.pgpass" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c statement_timeout=5000 -c default_transaction_read_only=on' /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U isusu_control_reporter -d isusu_control_plane -v ON_ERROR_STOP=1 -Atq "$@"; }
[[ $(reporter -c 'SELECT count(*) FROM public.workspace_rehearsal_overview') == 0 ]] || { echo 'Unexpected non-empty or unreadable initial inventory.' >&2; exit 1; }
if reporter -c 'SELECT count(*) FROM public.workspace_request' >/dev/null 2>&1; then echo 'Unexpected base-table access.' >&2; exit 1; fi
if reporter -c 'SELECT count(*) FROM public.control_plane_migration_evidence' >/dev/null 2>&1; then echo 'Unexpected migration metadata access.' >&2; exit 1; fi
# Exclusive creation prevents overwriting another reporting credential.
(set -o noclobber; cat "$tmp/reporter.pgpass" > "$cred/reporter.pgpass")
chmod 600 "$cred/reporter.pgpass"
admin isusu_control_plane -c 'SELECT count(*) AS verified_migrations FROM public.control_plane_migration_evidence'
node control-plane/src/write-operator-report.mjs
printf '\nDedicated control-plane database installed. Reporting connection verified. No tenant, DNS change, billing or commercial activation performed.\n'
