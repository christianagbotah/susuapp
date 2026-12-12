#!/usr/bin/env bash
# Operator-only recovery drill for the exact private pre-015 control-plane backup.
# Creates a NEW isolated recovery database, never drops or alters an existing DB.
set -euo pipefail
set +x
umask 077
[[ $# == 0 || ( $# == 1 && $1 == --check ) ]] || { echo 'Usage: verify-control-plane-recovery.sh [--check]' >&2; exit 1; }
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
initial=46d7888b47b9d337968831935f41c7af9eb32f47
upgrade=20c8ccf401f08e5c29edb2d3a7beae40badbb9a3
sha=eb8329367c20050dd402bb62ead7449d4798e879
repo=christianagbotah/susuapp
backup=/root/isusu-control-plane-dns-upgrade-$sha
restore=isusu_control_recovery_015
git -C "$root" merge-base --is-ancestor "$initial" "$upgrade"
git -C "$root" merge-base --is-ancestor "$upgrade" "$sha"
git -C "$root" merge-base --is-ancestor "$sha" HEAD
[[ $(gh run view 48458322174 -R "$repo" --json name,headSha,headBranch,event,conclusion --jq '.name+":"+.headSha+":"+.headBranch+":"+.event+":"+.conclusion') == "Release verification:$sha:main:push:success" ]]
proof=$(gh run list -R "$repo" --commit "$sha" --limit 100 --json headSha,headBranch,event,name,conclusion --jq '.[]|select(.headBranch=="main" and .event=="push" and .conclusion=="success")|[.headSha,.name]|@tsv')
for workflow in 'Release verification' 'Commercial security acceptance' 'Independent native client QA' 'Independent mobile QA binaries' 'Independent desktop client QA'; do
 grep -Fxq "$sha"$'\t'"$workflow" <<<"$proof"
done
mapfile -t paths < <(git -C "$root" ls-tree -r --name-only "$sha" -- control-plane/migrations | grep -E '^control-plane/migrations/[0-9]{3}_[a-z_]+\.sql$')
[[ ${#paths[@]} == 15 ]]
values14=''; values15=''
for i in "${!paths[@]}"; do
 path=${paths[i]}; printf -v n '%03d' "$((i+1))"
 [[ $path == control-plane/migrations/"$n"_* ]]
 source=$upgrade; if (( i<8 )); then source=$initial; elif (( i==14 )); then source=$sha; fi
 hash=$(git -C "$root" show "$source:$path" | sha256sum | cut -d' ' -f1)
 [[ $hash =~ ^[a-f0-9]{64}$ && $hash == "$(git -C "$root" show "$sha:$path" | sha256sum | cut -d' ' -f1)" ]]
 values15+="${values15:+,}('$path','$hash','$source')"
 if (( i<14 )); then values14+="${values14:+,}('$path','$hash','$source')"; fi
done
[[ $EUID == 0 && -d $backup && ! -L $backup && $(stat -c '%u:%a' "$backup") == 0:700 ]]
for f in pre-upgrade.dump SHA256SUMS inventory.txt; do [[ -f $backup/$f && ! -L $backup/$f && $(stat -c '%u:%a:%h' "$backup/$f") == 0:600:1 ]]; done
(cd "$backup"; [[ $(wc -l < SHA256SUMS) == 1 ]]; grep -Eq '^[a-f0-9]{64}  pre-upgrade\.dump$' SHA256SUMS; sha256sum -c SHA256SUMS; /usr/bin/pg_restore --list pre-upgrade.dump | cmp - inventory.txt; /usr/bin/pg_restore --exit-on-error --file=/dev/null pre-upgrade.dump)
echo 'Source release, all 15 expected migration hashes, backup checksum, inventory and complete archive decoding PASS.'
if [[ ${1:-} == --check ]]; then echo 'No database connection or restore performed.'; exit 0; fi
[[ -t 0 && -t 1 ]] || { echo 'Private interactive DBA session required.' >&2; exit 1; }
exec 9>/run/lock/isusupro-control-bootstrap.lock; flock -n 9
exec 8>/run/lock/isusupro-control-recovery.lock; flock -n 8
tmp=$(mktemp -d /run/isusu-control-recovery.XXXXXX)
trap 'rm -f -- "$tmp/dba.pgpass"; rmdir -- "$tmp"' EXIT
read -r -p 'Authorized PostgreSQL administrator [postgres]: ' dba
dba=${dba:-postgres}; [[ $dba =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ ]]
read -rs -p 'PostgreSQL administrator password: ' pw; printf '\n'; [[ -n $pw ]]
pw=${pw//\\/\\\\}; pw=${pw//:/\\:}
for database in isusu_control_plane "$restore"; do printf '127.0.0.1:5432:%s:%s:%s\n' "$database" "$dba" "$pw"; done > "$tmp/dba.pgpass"
unset pw
run(){ local db=$1; shift; env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c statement_timeout=60000 -c lock_timeout=10000 -c search_path=public,pg_catalog' /usr/bin/psql -X -qAt -w -h 127.0.0.1 -p 5432 -U "$dba" -d "$db" -v ON_ERROR_STOP=1 "$@"; }
provenance(){ local db=$1 count=$2 values=$3; run "$db" -c "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; WITH expected(path,sha256,source_commit) AS (VALUES $values), actual AS (SELECT path,sha256,source_commit FROM public.control_plane_migration_evidence), diff AS ((SELECT * FROM expected EXCEPT SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected)) SELECT current_database()='$db' AND (SELECT count(*) FROM actual)=$count AND NOT EXISTS(SELECT 1 FROM diff) AND NOT EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE activation_allowed); COMMIT;"; }
[[ $(run isusu_control_plane -c "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper)") == t ]]
[[ $(provenance isusu_control_plane 15 "$values15") == t ]]
echo 'Live installed evidence PASS: all 15 exact path/hash/source records, activation disabled.'
[[ $(run isusu_control_plane -c "SELECT NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='$restore')") == t ]] || { echo 'Recovery database already exists; preserve it and reconcile, never overwrite.' >&2; exit 1; }
read -r -p "Type RESTORE CONTROL 015 to create only $restore: " confirm
[[ $confirm == 'RESTORE CONTROL 015' ]] || { echo 'No database changes made.'; exit 1; }
# Initially refuse every connection, revoke PUBLIC, then permit the DBA's own
# connection. No grant to the live owner, reporter, applications or workers.
run isusu_control_plane -c "CREATE DATABASE $restore TEMPLATE template0 ALLOW_CONNECTIONS false;"
created_restore=true
fence_on_exit(){
 local status=$?
 if [[ ${created_restore:-false} == true ]]; then run isusu_control_plane -c "ALTER DATABASE $restore ALLOW_CONNECTIONS false;" >/dev/null || echo 'WARNING: DBA must fence the newly created recovery database.' >&2; fi
 rm -f -- "$tmp/dba.pgpass"; rmdir -- "$tmp"; return "$status"
}
trap fence_on_exit EXIT
run isusu_control_plane -c "REVOKE ALL ON DATABASE $restore FROM PUBLIC; ALTER DATABASE $restore ALLOW_CONNECTIONS true;"
[[ $(run "$restore" -c "SELECT current_database()='$restore' AND NOT has_database_privilege('isusu_control_reporter',current_database(),'CONNECT') AND NOT has_database_privilege('isusu_control_owner',current_database(),'CONNECT') AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolcanlogin AND NOT rolsuper AND has_database_privilege(oid,current_database(),'CONNECT'))") == t ]]
env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 /usr/bin/pg_restore -w -h 127.0.0.1 -p 5432 -U "$dba" -d "$restore" --exit-on-error --single-transaction --no-owner --no-privileges "$backup/pre-upgrade.dump"
[[ $(provenance "$restore" 14 "$values14") == t ]]
[[ $(run "$restore" -c "SELECT to_regclass('public.workspace_dns_rehearsal_receipt') IS NULL AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolcanlogin AND NOT rolsuper AND has_database_privilege(oid,current_database(),'CONNECT'))") == t ]]
# Retain the successful private database with connections disabled. Failed
# drills are retained for reconciliation; never drop an existing database.
run isusu_control_plane -c "ALTER DATABASE $restore ALLOW_CONNECTIONS false;"
[[ $(run isusu_control_plane -c "SELECT NOT datallowconn FROM pg_database WHERE datname='$restore'") == t ]]
echo 'PASS actual pre-015 backup restored in separate restricted database, 14 exact migration records verified, no activation; recovery database retained with connections disabled.'
