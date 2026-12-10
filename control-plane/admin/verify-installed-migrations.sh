#!/usr/bin/env bash
# Read-only audit of the known 001-014 installation history. Never modifies grants or data.
set -euo pipefail
set +x
umask 077
[[ $# == 0 || ( $# == 1 && $1 == --source-only ) ]] || { echo 'Usage: verify-installed-migrations.sh [--source-only]' >&2; exit 1; }
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
repo=christianagbotah/susuapp
initial=46d7888b47b9d337968831935f41c7af9eb32f47
upgrade=20c8ccf401f08e5c29edb2d3a7beae40badbb9a3
[[ $(gh run view 46396793140 -R "$repo" --json conclusion,headSha,name --jq '.conclusion+":"+ .headSha+":"+ .name') == "success:$initial:Release verification" ]]
[[ $(gh run view 46396793140 -R "$repo" --json jobs --jq '[.jobs[]|select(.name=="postgres-domain" and .conclusion=="success")]|length') == 1 ]]
proof=$(gh run list -R "$repo" --commit "$upgrade" --limit 30 --json headSha,name,conclusion --jq '.[]|select(.conclusion=="success")|[.headSha,.name]|@tsv')
for workflow in 'Release verification' 'Commercial security acceptance' 'Independent native client QA' 'Independent mobile QA binaries' 'Independent desktop client QA'; do
 grep -Fxq "$upgrade"$'\t'"$workflow" <<<"$proof"
done
git merge-base --is-ancestor "$initial" "$upgrade"
mapfile -t paths < <(git ls-tree -r --name-only "$upgrade" -- control-plane/migrations | grep -E '^control-plane/migrations/[0-9]{3}_[a-z_]+\.sql$')
[[ ${#paths[@]} == 14 ]]
values=''
for idx in "${!paths[@]}"; do
 path=${paths[idx]}
 printf -v expected '%03d' "$((idx+1))"
 [[ $path == control-plane/migrations/"$expected"_* && $path =~ ^control-plane/migrations/[0-9]{3}_[a-z_]+\.sql$ ]]
 source=$upgrade
 if (( idx < 8 )); then source=$initial; fi
 hash=$(git show "$source:$path" | sha256sum | cut -d' ' -f1)
 [[ $hash =~ ^[a-f0-9]{64}$ && $hash == "$(git show "$upgrade:$path" | sha256sum | cut -d' ' -f1)" ]]
 values+="${values:+,}('$path','$hash','$source')"
done
echo 'Source audit PASS: 14 expected migrations; original and upgrade release checks passed.'
if [[ ${1:-} == --source-only ]]; then echo 'Installed database evidence NOT checked. Activation disabled.'; exit 0; fi
[[ -t 0 && -t 1 ]] || { echo 'Private interactive DBA session required.' >&2; exit 1; }
read -r -p 'Authorized PostgreSQL administrator [postgres]: ' dba
dba=${dba:-postgres}
[[ $dba =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ ]]
# psql requests the password on the private terminal; no password file or shell variable.
sql="BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
WITH expected(path,sha256,source_commit) AS (VALUES $values),
actual AS (SELECT path,sha256,source_commit FROM public.control_plane_migration_evidence),
diff AS ((SELECT * FROM expected EXCEPT SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected))
SELECT current_database()='isusu_control_plane' AND (SELECT count(*) FROM actual)=14 AND NOT EXISTS(SELECT 1 FROM diff) AND NOT EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE activation_allowed);
COMMIT;"
result=$(env -i PATH=/usr/bin:/bin TERM="${TERM:-dumb}" PGPASSFILE=/dev/null PGCONNECT_TIMEOUT=5 PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000' /usr/bin/psql -X -qAt -W -h 127.0.0.1 -p 5432 -U "$dba" -d isusu_control_plane -v ON_ERROR_STOP=1 -c "$sql")
[[ $result == t ]] || { echo 'Installed migration provenance or activation state differs; DBA review required.' >&2; exit 1; }
echo 'Installed evidence PASS: all 14 path/hash/source records match; activation disabled.'
echo 'This does not establish physical schema equivalence, backup restore or commercial acceptance.'
