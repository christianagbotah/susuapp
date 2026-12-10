#!/usr/bin/env bash
# Additive 015 upgrade only. No provider credentials or worker grants.
set -euo pipefail
set +x
umask 077
check=false
if [[ ${1:-} == --check ]]; then check=true; shift; fi
[[ $# == 2 && $1 =~ ^[0-9]+$ && $2 =~ ^[a-f0-9]{40}$ ]] || { echo 'Usage: upgrade-dns-rehearsal.sh [--check] <verified-main-run> <commit>' >&2; exit 1; }
if ! $check; then [[ $EUID == 0 && -t 0 && -t 1 ]] || { echo 'Private interactive DBA session required.' >&2; exit 1; }; fi
run=$1; sha=$2; repo=christianagbotah/susuapp
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd); cd "$root"
initial=46d7888b47b9d337968831935f41c7af9eb32f47
upgrade=20c8ccf401f08e5c29edb2d3a7beae40badbb9a3
path15=control-plane/migrations/015_workspace_dns_rehearsal.sql
[[ $(gh run view "$run" -R "$repo" --json name,headSha,headBranch,event,conclusion --jq '.name+":"+.headSha+":"+.headBranch+":"+.event+":"+.conclusion') == "Release verification:$sha:main:push:success" ]]
[[ $(gh run view "$run" -R "$repo" --json jobs --jq '[.jobs[]|select(.name=="postgres-domain" and .conclusion=="success")]|length') == 1 ]]
proof=$(gh run list -R "$repo" --commit "$sha" --limit 100 --json headSha,headBranch,event,name,conclusion --jq '.[]|select(.headBranch=="main" and .event=="push" and .conclusion=="success")|[.headSha,.name]|@tsv')
for workflow in 'Release verification' 'Commercial security acceptance' 'Independent native client QA' 'Independent mobile QA binaries' 'Independent desktop client QA'; do
 grep -Fxq "$sha"$'\t'"$workflow" <<<"$proof"
done
git merge-base --is-ancestor "$initial" "$upgrade"
git merge-base --is-ancestor "$upgrade" "$sha"
git merge-base --is-ancestor "$sha" HEAD
mapfile -t paths < <(git ls-tree -r --name-only "$sha" -- control-plane/migrations | grep -E '^control-plane/migrations/[0-9]{3}_[a-z_]+\.sql$')
[[ ${#paths[@]} == 15 && ${paths[14]} == "$path15" ]]
values=''
for idx in "${!paths[@]}"; do
 path=${paths[idx]}; printf -v expected '%03d' "$((idx+1))"
 [[ $path == control-plane/migrations/"$expected"_* ]]
 source=$upgrade
 if (( idx < 8 )); then source=$initial; elif (( idx == 14 )); then source=$sha; fi
 hash=$(git show "$source:$path" | sha256sum | cut -d' ' -f1)
 [[ $hash =~ ^[a-f0-9]{64}$ && $hash == "$(git show "$sha:$path" | sha256sum | cut -d' ' -f1)" ]]
 if (( idx < 14 )); then values+="${values:+,}('$path','$hash','$source')"; else hash15=$hash; fi
done
echo 'Verified exact main release, all five workflows and unchanged 001–014 migration sources.'
if $check; then echo 'Source-only preflight; installed database not checked.'; exit 0; fi
exec 9>/run/lock/isusupro-control-bootstrap.lock; flock -n 9
tmp=$(mktemp -d /run/isusu-dns-upgrade.XXXXXX)
cleanup(){ rm -f -- "$tmp/dba.pgpass" "$tmp/migration.sql"; rmdir -- "$tmp"; }
trap cleanup EXIT
read -r -p 'Authorized PostgreSQL administrator [postgres]: ' dba
dba=${dba:-postgres}; [[ $dba =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ ]]
read -rs -p 'PostgreSQL administrator password: ' pw; printf '\n'; [[ -n $pw ]]
pw=${pw//\\/\\\\}; pw=${pw//:/\\:}
printf '127.0.0.1:5432:isusu_control_plane:%s:%s\n' "$dba" "$pw" > "$tmp/dba.pgpass"; unset pw
admin(){ env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c statement_timeout=60000 -c lock_timeout=10000' /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U "$dba" -d isusu_control_plane -v ON_ERROR_STOP=1 -P pager=off "$@"; }
baseline="WITH expected(path,sha256,source_commit) AS (VALUES $values), actual AS (SELECT path,sha256,source_commit FROM public.control_plane_migration_evidence), diff AS ((SELECT * FROM expected EXCEPT SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected)) SELECT current_database()='isusu_control_plane' AND (SELECT count(*) FROM actual)=14 AND NOT EXISTS(SELECT 1 FROM diff) AND NOT EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE activation_allowed)"
[[ $(admin -Atq -c "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper)") == t && $(admin -Atq -c "$baseline") == t ]] || { echo 'DBA authority or installed baseline mismatch.' >&2; exit 1; }
backup=/root/isusu-control-plane-dns-upgrade-$sha
[[ ! -e $backup && ! -L $backup ]]; mkdir -m 700 "$backup"
env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 /usr/bin/pg_dump -w -h 127.0.0.1 -p 5432 -U "$dba" -d isusu_control_plane --format=custom --file="$backup/pre-upgrade.dump"
/usr/bin/pg_restore --list "$backup/pre-upgrade.dump" > "$backup/inventory.txt"
(cd "$backup" && sha256sum pre-upgrade.dump > SHA256SUMS && sha256sum -c SHA256SUMS)
read -r -p 'Type APPLY 015 to authorize this additive metadata migration: ' confirm
[[ $confirm == 'APPLY 015' ]] || { echo 'No database changes made; backup retained.'; exit 1; }
{
 printf 'BEGIN;\nSELECT pg_advisory_xact_lock(183741,501);\nSET LOCAL ROLE isusu_control_owner;\nLOCK TABLE public.control_plane_migration_evidence IN EXCLUSIVE MODE;\n'
 printf 'DO $$ BEGIN IF NOT (%s) THEN RAISE EXCEPTION '\''Baseline changed'\''; END IF; END $$;\n' "$baseline"
 git show "$sha:$path15"; printf '\n'
 printf "INSERT INTO public.control_plane_migration_evidence(path,sha256,source_commit) VALUES('%s','%s','%s');\n" "$path15" "$hash15" "$sha"
 cat <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM public.control_plane_migration_evidence)<>15 OR EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE activation_allowed) OR EXISTS(SELECT 1 FROM public.workspace_dns_rehearsal_claim) OR EXISTS(SELECT 1 FROM public.workspace_dns_rehearsal_dispatch) OR EXISTS(SELECT 1 FROM public.workspace_dns_rehearsal_receipt) THEN RAISE EXCEPTION 'Unexpected migration state'; END IF;
 IF has_function_privilege('isusu_control_reporter','public.claim_workspace_dns_fixture(uuid,uuid,uuid,text,text,text,text,text)','EXECUTE') OR has_function_privilege('isusu_control_reporter','public.mark_workspace_dns_fixture_dispatch(uuid,text)','EXECUTE') OR has_function_privilege('isusu_control_reporter','public.finish_workspace_dns_fixture(uuid,text,text,text,text)','EXECUTE') OR has_table_privilege('isusu_control_reporter','public.workspace_dns_rehearsal_claim','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege('isusu_control_reporter','public.workspace_dns_rehearsal_dispatch','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege('isusu_control_reporter','public.workspace_dns_rehearsal_receipt','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Unexpected reporter privileges'; END IF;
END $$;
COMMIT;
SQL
} > "$tmp/migration.sql"
admin -f "$tmp/migration.sql"
echo 'Migration 015 applied; no worker grants, DNS changes or activation. Backup checksum verified, restore drill still required.'
