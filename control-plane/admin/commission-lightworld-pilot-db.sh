#!/usr/bin/env bash
# Exact registered internal synthetic pilot only. No live financial data or public service.
set -euo pipefail
set +x
umask 077
[[ $# == 0 || ( $# == 1 && $1 == --check ) ]] || exit 1
[[ $EUID == 0 ]]
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
sha=61b883007777b4d410eb0c1020b43cb3d16b174f
repo=christianagbotah/susuapp
stage=/opt/isusupro-staging/runtime-commissioning-20261211-p3kbPj
pilot=/opt/isusupro-staging/first-pilot-plan-n6DNt1
db=isusupro_lightworld_pilot
migration=${db}_migration
runtime=${db}_app
workspace=82e12aaa-77c5-4d07-9ee9-0885ad418b90
allocation=fd1db499-6883-42ce-a92b-a87fbc184754
[[ $(stat -c '%u:%a' "$pilot") == 0:700 && $(stat -c '%u:%a' "$stage") == 0:700 && ! -L $pilot && ! -L $stage ]]
[[ $(gh run view 48899064516 -R "$repo" --json name,headSha,headBranch,event,conclusion --jq '.name+":"+.headSha+":"+.headBranch+":"+.event+":"+.conclusion') == "Release verification:$sha:main:push:success" ]]
proof=$(gh run list -R "$repo" --commit "$sha" --limit 100 --json headSha,headBranch,event,name,conclusion --jq '.[]|select(.headBranch=="main" and .event=="push" and .conclusion=="success")|[.headSha,.name]|@tsv')
for w in 'Release verification' 'Commercial security acceptance' 'Independent native client QA' 'Independent mobile QA binaries' 'Independent desktop client QA'; do grep -Fxq "$sha"$'\t'"$w" <<<"$proof"; done
git -C "$root" merge-base --is-ancestor "$sha" HEAD
# Use the exact release preparer, not an altered copy.
for f in scripts/ops/prepare_workspace_runtime.py scripts/ops/durable_release.py; do git -C "$root" show "$sha:$f" | cmp - "$root/$f"; done
report(){ env -i PATH=/usr/bin:/bin PGPASSFILE=/etc/isusupro-control-plane/credentials/reporter.pgpass PGCONNECT_TIMEOUT=5 PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000' /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U isusu_control_reporter -d isusu_control_plane -v ON_ERROR_STOP=1 -Atq -c "$1"; }
[[ $(report "SELECT count(*)=1 FROM public.workspace_rehearsal_overview WHERE workspace_request_id='$workspace' AND slug='lightworld-pilot' AND plan_id='starter' AND requested_branches=1 AND release_sha='$sha' AND hostname='lightworld-pilot-isusu.lightworldtech.com' AND rehearsal_status='rehearsal_pending' AND NOT activation_allowed") == t ]]
[[ $(report "SELECT NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='$db') AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('$migration','$runtime'))") == t ]] || { echo 'Pilot database/role already exists; reconcile rather than overwrite.' >&2; exit 1; }
(cd "$stage/assets"; sha256sum -c RUNTIME-SHA256SUMS.txt)
echo 'Verified registered pilot, exact accepted release and absent tenant database/roles.'
if [[ ${1:-} == --check ]]; then echo 'Read-only preflight complete. No database or role created.'; exit 0; fi
[[ -t 0 && -t 1 ]] || { echo 'Private interactive root DBA session required.' >&2; exit 1; }
exec 9>/run/lock/lightworld-deploy/heavy-deploy.lock; flock -n 9
exec 8>/run/lock/isusupro-control-bootstrap.lock; flock -n 8
# Fresh independent extraction; no mutable existing prepared tree is trusted.
candidate=$(python3 "$root/scripts/ops/prepare_workspace_runtime.py" --sha "$sha" --assets "$stage/assets" --receipt "$stage/verified-download.json" --source "$root" --output-root "$stage/prepared")
api=$candidate/api
engine=$api/node_modules/@prisma/engines/schema-engine-debian-openssl-3.0.x
[[ -f $engine && -x $engine && ! -L $engine ]]
"$engine" --version
# Exact migration files must match the accepted Git source.
while IFS= read -r f; do git -C "$root" show "$sha:mini-services/isusu-api/$f" | cmp - "$api/$f"; done < <(git -C "$root" ls-tree -r --name-only "$sha" mini-services/isusu-api/prisma/postgresql/migrations | sed 's#^mini-services/isusu-api/##')
tmp=$(mktemp -d /run/isusu-pilot-db.XXXXXX)
created_db=false; created_roles=false; complete=false
cleanup(){
 local status=$?
 if ! $complete; then
  if $created_roles; then admin isusu_control_plane -c "ALTER ROLE $migration NOLOGIN PASSWORD NULL; ALTER ROLE $runtime NOLOGIN PASSWORD NULL;" >/dev/null || echo 'WARNING: DBA must fence pilot roles.' >&2; fi
  if $created_db; then admin isusu_control_plane -c "ALTER DATABASE $db ALLOW_CONNECTIONS false;" >/dev/null || echo 'WARNING: DBA must fence pilot database.' >&2; fi
 fi
 rm -f -- "$tmp/dba.pgpass" "$tmp/migration.pgpass"; rmdir -- "$tmp"; unset pw migpass apppass jwt; return "$status"
}
trap cleanup EXIT
read -r -p 'Authorized PostgreSQL administrator [postgres]: ' dba
dba=${dba:-postgres}; [[ $dba =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ ]]
read -rs -p 'PostgreSQL administrator password: ' pw; printf '\n'; [[ -n $pw ]]
pw=${pw//\\/\\\\}; pw=${pw//:/\\:}
for name in isusu_control_plane "$db"; do printf '127.0.0.1:5432:%s:%s:%s\n' "$name" "$dba" "$pw"; done > "$tmp/dba.pgpass"
unset pw
admin(){ local name=$1; shift; env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/dba.pgpass" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c statement_timeout=60000 -c lock_timeout=10000 -c search_path=public,pg_catalog' /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U "$dba" -d "$name" -v ON_ERROR_STOP=1 -Atq "$@"; }
[[ $(admin isusu_control_plane -c "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper) AND EXISTS(SELECT 1 FROM public.workspace_allocation a JOIN public.workspace_request w ON w.id=a.workspace_request_id JOIN public.workspace_port_reservation p ON p.allocation_id=a.id WHERE a.id='$allocation' AND w.id='$workspace' AND a.release_sha='$sha' AND a.status='planned' GROUP BY a.id HAVING count(*)=2 AND max(p.port) FILTER(WHERE p.service='web')=21981 AND max(p.port) FILTER(WHERE p.service='api')=21982) AND NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='$db') AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('$migration','$runtime'))") == t ]]
# Compare exact migration provenance from independently trusted Git objects.
values=''; initial=46d7888b47b9d337968831935f41c7af9eb32f47; upgrade=20c8ccf401f08e5c29edb2d3a7beae40badbb9a3; dns=eb8329367c20050dd402bb62ead7449d4798e879
mapfile -t paths < <(git -C "$root" ls-tree -r --name-only "$dns" control-plane/migrations | grep -E '^control-plane/migrations/[0-9]{3}_[a-z_]+\.sql$')
[[ ${#paths[@]} == 15 ]]
for i in "${!paths[@]}"; do path=${paths[i]}; source=$upgrade; if (( i<8 )); then source=$initial; elif (( i==14 )); then source=$dns; fi; h=$(git -C "$root" show "$source:$path" | sha256sum | cut -d' ' -f1); [[ $h =~ ^[a-f0-9]{64}$ ]]; values+="${values:+,}('$path','$h','$source')"; done
[[ $(admin isusu_control_plane -c "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; WITH expected(path,sha256,source_commit) AS (VALUES $values), actual AS (SELECT path,sha256,source_commit FROM public.control_plane_migration_evidence), diff AS ((SELECT * FROM expected EXCEPT SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected)) SELECT (SELECT count(*) FROM actual)=15 AND NOT EXISTS(SELECT 1 FROM diff) AND NOT EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE activation_allowed); COMMIT;") == t ]]
read -r -p 'Type INSTALL PILOT DB to create only the empty dedicated pilot database and roles: ' confirm
[[ $confirm == 'INSTALL PILOT DB' ]]
# Passwords are random hexadecimal strings; never passed as command arguments or printed.
migpass=$(openssl rand -hex 32); apppass=$(openssl rand -hex 32); jwt=$(openssl rand -hex 48)
[[ $migpass =~ ^[a-f0-9]{64}$ && $apppass =~ ^[a-f0-9]{64}$ && $jwt =~ ^[a-f0-9]{96}$ ]]
slot=$(mktemp -d "$pilot/db-credentials-XXXXXX")
printf 'postgresql://%s:%s@127.0.0.1:5432/%s?schema=public\n' "$runtime" "$apppass" "$db" > "$slot/db-url"
printf '%s\n' "$jwt" > "$slot/jwt-secret"
# Roles remain fenced until the database is restricted. Migration login is temporary.
admin isusu_control_plane -c "BEGIN; CREATE ROLE $migration NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT; CREATE ROLE $runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT; COMMIT;"
created_roles=true
admin isusu_control_plane -c "CREATE DATABASE $db OWNER $migration TEMPLATE template0 ALLOW_CONNECTIONS false;"
created_db=true
admin isusu_control_plane -c "REVOKE ALL ON DATABASE $db FROM PUBLIC; GRANT CONNECT ON DATABASE $db TO $runtime; ALTER DATABASE $db ALLOW_CONNECTIONS true;"
admin "$db" -c "REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE,CREATE ON SCHEMA public TO $migration; GRANT USAGE ON SCHEMA public TO $runtime;"
# Ensure there is no cross-tenant access before any pilot login is enabled.
[[ $(admin "$db" -c "SELECT NOT EXISTS(SELECT 1 FROM pg_database WHERE left(datname,9)='isusupro_' AND datname<>current_database() AND (has_database_privilege('$runtime',oid,'CONNECT') OR has_database_privilege('$migration',oid,'CONNECT'))) AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolcanlogin AND NOT rolsuper AND rolname NOT IN ('$runtime','$migration') AND has_database_privilege(oid,current_database(),'CONNECT'))") == t ]]
printf "ALTER ROLE %s LOGIN PASSWORD '%s';\n" "$migration" "$migpass" | admin "$db" -f -
# Prisma uses a dedicated migration login, never the runtime identity or DBA credentials.
(
 cd "$api"
 export DATABASE_URL="postgresql://$migration:$migpass@127.0.0.1:5432/$db?schema=public"
 export PRISMA_SCHEMA_ENGINE_BINARY="$engine" PRISMA_QUERY_ENGINE_LIBRARY="$api/node_modules/.prisma/client/libquery_engine-rhel-openssl-3.0.x.so.node" CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
 /usr/bin/node node_modules/prisma/build/index.js migrate deploy --schema prisma/postgresql/schema.postgresql.ci.prisma
 /usr/bin/node node_modules/prisma/build/index.js migrate status --schema prisma/postgresql/schema.postgresql.ci.prisma
)
admin "$db" -c "ALTER ROLE $migration NOLOGIN PASSWORD NULL; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO $runtime; REVOKE ALL ON TABLE public._prisma_migrations FROM $runtime;"
# Verify ownership, exact table CRUD boundary, migration evidence, empty user table.
[[ $(admin "$db" -c "SELECT NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='$migration' AND rolcanlogin) AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='$runtime' AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) AND NOT EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('$runtime','$migration')) AND NOT has_schema_privilege('$runtime','public','CREATE') AND NOT has_database_privilege('$runtime',current_database(),'CREATE') AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (c.relowner<>(SELECT oid FROM pg_roles WHERE rolname='$migration') OR has_table_privilege('$runtime',c.oid,'SELECT')<>(c.relname<>'_prisma_migrations') OR has_table_privilege('$runtime',c.oid,'INSERT')<>(c.relname<>'_prisma_migrations') OR has_table_privilege('$runtime',c.oid,'UPDATE')<>(c.relname<>'_prisma_migrations') OR has_table_privilege('$runtime',c.oid,'DELETE')<>(c.relname<>'_prisma_migrations'))) AND NOT EXISTS(SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL) AND (SELECT count(*) FROM public.\"User\")=0") == t ]]
printf "ALTER ROLE %s LOGIN PASSWORD '%s';\n" "$runtime" "$apppass" | admin "$db" -f -
# Verify real login without disclosing the secret. Private temporary pgpass.
printf '127.0.0.1:5432:%s:%s:%s\n' "$db" "$runtime" "$apppass" > "$tmp/migration.pgpass"
[[ $(env -i PATH=/usr/bin:/bin PGPASSFILE="$tmp/migration.pgpass" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000' /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U "$runtime" -d "$db" -v ON_ERROR_STOP=1 -Atq -c 'SELECT current_database()='\''isusupro_lightworld_pilot'\'' AND current_user='\''isusupro_lightworld_pilot_app'\'' AND (SELECT count(*) FROM public."User")=0') == t ]]
printf '%s\n' "$candidate" > "$slot/prepared-runtime-path"
printf 'database=%s\nrelease=%s\nworkspace=%s\nactivation=disabled\n' "$db" "$sha" "$workspace" > "$slot/DATABASE-PREPARED"
complete=true
echo "PASS dedicated empty pilot PostgreSQL schema and restricted runtime login. Private credentials retained at $slot. No services, DNS, users or payments activated."
