#!/usr/bin/env bash
# Private DBA-approved additive upgrade. Does not grant live workers or activate tenants.
set -euo pipefail
set +x
umask 077
check_only=false
if [[ ${1:-} == --check ]]; then check_only=true; shift; fi
[[ $# == 2 && $1 =~ ^[0-9]+$ && $2 =~ ^[a-f0-9]{40}$ ]] || { echo 'Usage: upgrade-subscription-control-plane.sh [--check] <verified-release-run> <commit-sha>' >&2; exit 1; }
if ! $check_only; then [[ $EUID == 0 && -t 0 && -t 1 ]] || { echo 'Private interactive root SSH required.' >&2; exit 1; }; fi
run=$1; sha=$2; repo=christianagbotah/susuapp
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd); cd "$root"
[[ $(gh run view "$run" -R "$repo" --json conclusion,headSha,name --jq '.conclusion+":"+ .headSha+":"+ .name') == "success:$sha:Release verification" ]]
[[ $(gh run view "$run" -R "$repo" --json jobs --jq '[.jobs[]|select(.name=="postgres-domain" and .conclusion=="success")]|length') == 1 ]]
git cat-file -e "$sha^{commit}"
git merge-base --is-ancestor "$sha" HEAD || { echo 'Verified release is not in the current source history.' >&2; exit 1; }
# Independently require all exact-commit workflow outcomes; an isolated SQL pass is insufficient.
proof=$(gh run list -R "$repo" --commit "$sha" --limit 30 --json headSha,name,conclusion --jq '.[]|select(.conclusion=="success")|[.headSha,.name]|@tsv')
for workflow in 'Release verification' 'Commercial security acceptance' 'Independent native client QA' 'Independent mobile QA binaries' 'Independent desktop client QA'; do
 grep -Fxq "$sha"$'\t'"$workflow" <<<"$proof" || { echo "Missing verified workflow: $workflow" >&2; exit 1; }
done
mapfile -t migrations < <(git ls-tree -r --name-only "$sha" -- control-plane/migrations | grep -E '^control-plane/migrations/[0-9]{3}_[a-z_]+\.sql$')
[[ ${#migrations[@]} == 14 && ${migrations[8]} == control-plane/migrations/009_subscription_checkout_evidence.sql && ${migrations[13]} == control-plane/migrations/014_subscriber_checkout.sql ]]
for idx in "${!migrations[@]}"; do printf -v expected '%03d' "$((idx+1))"; [[ ${migrations[idx]} == control-plane/migrations/"$expected"_* ]]; done
echo "Verified release $sha, all five CI workflows, 14 source migrations. Commercial activation stays disabled."
if $check_only; then echo 'Source and CI preflight only; live database, privileges and backup not checked.'; exit 0; fi
[[ -d /etc/isusupro-control-plane/credentials && ! -L /etc/isusupro-control-plane/credentials && $(stat -c '%u:%a' /etc/isusupro-control-plane/credentials) == 0:700 ]]
exec 9>/run/lock/isusupro-control-bootstrap.lock; flock -n 9
tmp=$(mktemp -d /run/isusu-upgrade.XXXXXX)
cleanup(){ rm -f -- "$tmp/dba.pgpass" "$tmp/migrations.sql"; rmdir -- "$tmp"; }
trap cleanup EXIT
read -r -p 'Authorized PostgreSQL administrator [postgres]: ' dba
dba=${dba:-postgres}; [[ $dba =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ ]]
read -rs -p 'PostgreSQL administrator password: ' pw; printf '\n'; [[ -n $pw ]]
pw=${pw//\\/\\\\}; pw=${pw//:/\\:}
printf '127.0.0.1:5432:isusu_control_plane:%s:%s\n' "$dba" "$pw" > "$tmp/dba.pgpass"; unset pw
admin(){ env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c statement_timeout=60000 -c lock_timeout=10000' /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U "$dba" -d isusu_control_plane -v ON_ERROR_STOP=1 -P pager=off "$@"; }
[[ $(admin -Atq -c "SELECT current_database()='isusu_control_plane' AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper) AND (SELECT count(*) FROM public.control_plane_migration_evidence)=8") == t ]] || { echo 'Unexpected database, authority or migration baseline. No change made.' >&2; exit 1; }
for path in "${migrations[@]:0:8}"; do
 hash=$(git show "$sha:$path" | sha256sum | cut -d' ' -f1)
 [[ $(admin -Atq -c "SELECT sha256 FROM public.control_plane_migration_evidence WHERE path='$path'") == "$hash" ]] || { echo 'Baseline hash mismatch; stopped.' >&2; exit 1; }
done
backup_dir=/root/isusu-control-plane-upgrade-$sha
[[ ! -e $backup_dir && ! -L $backup_dir ]]; mkdir -m 700 "$backup_dir"
env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 /usr/bin/pg_dump -w -h 127.0.0.1 -p 5432 -U "$dba" -d isusu_control_plane --format=custom --file="$backup_dir/pre-upgrade.dump"
chmod 600 "$backup_dir/pre-upgrade.dump"; /usr/bin/pg_restore --list "$backup_dir/pre-upgrade.dump" > "$backup_dir/pre-upgrade.inventory"
(cd "$backup_dir" && sha256sum pre-upgrade.dump > SHA256SUMS && sha256sum -c SHA256SUMS)
read -r -p 'Type APPLY 009-014 to authorize the dedicated additive migration: ' confirm
[[ $confirm == 'APPLY 009-014' ]] || { echo 'No database changes made; backup retained.'; exit 1; }
{
 printf 'BEGIN;\nSELECT pg_advisory_xact_lock(183741,501);\nSET LOCAL ROLE isusu_control_owner;\nLOCK TABLE public.control_plane_migration_evidence IN EXCLUSIVE MODE;\n'
 printf 'DO $$ BEGIN IF (SELECT count(*) FROM public.control_plane_migration_evidence)<>8 THEN RAISE EXCEPTION '\''Baseline changed'\''; END IF; END $$;\n'
 for path in "${migrations[@]:0:8}"; do
  hash=$(git show "$sha:$path" | sha256sum | cut -d' ' -f1)
  printf "DO \$\$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.control_plane_migration_evidence WHERE path='%s' AND sha256='%s') THEN RAISE EXCEPTION 'Baseline mismatch'; END IF; END \$\$;\n" "$path" "$hash"
 done
 for path in "${migrations[@]:8}"; do
  git show "$sha:$path"; printf '\n'
  hash=$(git show "$sha:$path" | sha256sum | cut -d' ' -f1)
  printf "INSERT INTO public.control_plane_migration_evidence(path,sha256,source_commit) VALUES('%s','%s','%s');\n" "$path" "$hash" "$sha"
 done
 printf "DO \$\$ BEGIN IF (SELECT count(*) FROM public.control_plane_migration_evidence)<>14 OR EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE activation_allowed) THEN RAISE EXCEPTION 'Unexpected migration or activation state'; END IF; IF has_function_privilege('isusu_control_reporter','public.record_collection_payment(uuid,text,text,integer,integer,integer,integer,text)','EXECUTE') OR has_function_privilege('isusu_control_reporter','public.read_subscriber_portal_with_renewal(text)','EXECUTE') OR has_table_privilege('isusu_control_reporter','public.subscription_renewal_notice','SELECT') OR has_function_privilege('isusu_control_reporter','public.request_subscriber_checkout(text,uuid,uuid,text)','EXECUTE') OR has_function_privilege('isusu_control_reporter','public.read_subscriber_receipt(text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Reporter privilege drift'; END IF; END \$\$;\nCOMMIT;\n"
} > "$tmp/migrations.sql"
admin -f "$tmp/migrations.sql"
admin -c 'SELECT count(*) AS verified_migrations FROM public.control_plane_migration_evidence'
echo 'Additive upgrade applied. No customer, collection worker, reminder scheduler or workspace activation enabled.'
