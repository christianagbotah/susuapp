#!/usr/bin/env bash
# Only the disposable GitHub CI PostgreSQL service. Never a VPS database.
set -euo pipefail
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${ISUSU_POSTGRES_CI_CONTAINER:-} =~ ^[a-f0-9]{12,64}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
root=$(cd "$(dirname "$0")/.." && pwd)
docker exec "$ISUSU_POSTGRES_CI_CONTAINER" createdb -U isusu_ci --template=template0 isusu_ci_control_plane
psql_control(){ docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusu_ci_control_plane "$@"; }
psql_control < "$root/control-plane/migrations/001_workspace_registry.sql"
psql_control <<'SQL'
INSERT INTO workspace_request(id,slug,plan_id,catalog_version,requested_branches,hosting) VALUES ('00000000-0000-4000-8000-000000000001','sample-one','free','proposal-2026-11-30-v1',1,'managed'),('00000000-0000-4000-8000-000000000002','sample-two','starter','proposal-2026-11-30-v1',3,'managed');
DO $$ BEGIN
IF (SELECT count(DISTINCT database_name) FROM workspace_request)<>2 OR (SELECT database_name FROM workspace_request WHERE slug='sample-one')<>'isusupro_sample_one' THEN RAISE EXCEPTION 'Distinct name generation failed'; END IF;
IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename<>'workspace_request') THEN RAISE EXCEPTION 'Control plane unexpectedly contains other tables'; END IF;
BEGIN UPDATE workspace_request SET requested_branches=2 WHERE slug='sample-one'; RAISE EXCEPTION 'Branch limit accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE workspace_request SET slug='sample-two' WHERE slug='sample-one'; RAISE EXCEPTION 'Duplicate slug accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
BEGIN UPDATE workspace_request SET slug='admin' WHERE slug='sample-one'; RAISE EXCEPTION 'Reserved name accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE workspace_request SET hosting='client' WHERE slug='sample-one'; RAISE EXCEPTION 'Ineligible hosting accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE workspace_request SET status='ready' WHERE slug='sample-one'; RAISE EXCEPTION 'Unapproved activation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
echo 'Separate control-plane request registry: distinct names, branch limits, reserved names, duplicate rejection and activation lock verified'
