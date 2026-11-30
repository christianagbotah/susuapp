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

psql_control < "$root/control-plane/migrations/002_subscription_proposals.sql"
psql_control <<'SQL'
DO $$ DECLARE r uuid:='00000000-0000-4000-8000-000000000003'; p uuid:='00000000-0000-4000-8000-000000000004'; BEGIN
IF record_workspace_proposal(r,p,'sample-three','growth',5,'managed')<>p THEN RAISE EXCEPTION 'Proposal identity differs'; END IF;
IF record_workspace_proposal(r,p,'sample-three','growth',5,'managed')<>p THEN RAISE EXCEPTION 'Replay differs'; END IF;
IF (SELECT count(*) FROM subscription_proposal WHERE workspace_request_id=r)<>1 THEN RAISE EXCEPTION 'Duplicate proposal'; END IF;
IF (SELECT monthly_p FROM package_revision WHERE plan_id='growth')<>39900 THEN RAISE EXCEPTION 'Incorrect proposal price'; END IF;
BEGIN PERFORM record_workspace_proposal(r,p,'sample-three','growth',4,'managed'); RAISE EXCEPTION 'Conflicting replay accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN PERFORM record_workspace_proposal(r,'00000000-0000-4000-8000-000000000005','sample-three','growth',5,'managed'); RAISE EXCEPTION 'Conflicting proposal id accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE package_revision SET monthly_p=1 WHERE plan_id='growth'; RAISE EXCEPTION 'Revision mutated'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE subscription_proposal SET status='active' WHERE id=p; RAISE EXCEPTION 'Unverified activation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN INSERT INTO subscription_proposal(id,workspace_request_id,catalog_version,plan_id) VALUES('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','proposal-2026-11-30-v1','enterprise'); RAISE EXCEPTION 'Mismatched plan accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
SQL
echo 'Immutable proposed catalog, atomic request/proposal recording, replay and activation denial verified'
# Exercise real concurrent clients against the disposable control-plane database.
# No production subscription, tenant, or database is provisioned.
request="SELECT record_workspace_proposal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000011','race-replay','starter',3,'managed')"
psql_control -At -c "$request" > "$RUNNER_TEMP/isusu-request-replay-one" & first=$!
psql_control -At -c "$request" > "$RUNNER_TEMP/isusu-request-replay-two" & second=$!
wait "$first"; wait "$second"
cmp "$RUNNER_TEMP/isusu-request-replay-one" "$RUNNER_TEMP/isusu-request-replay-two"
[[ $(cat "$RUNNER_TEMP/isusu-request-replay-one") == '00000000-0000-4000-8000-000000000011' ]]
[[ $(psql_control -At -c "SELECT count(*) FROM workspace_request WHERE slug='race-replay'") == 1 ]]
[[ $(psql_control -At -c "SELECT count(*) FROM subscription_proposal WHERE workspace_request_id='00000000-0000-4000-8000-000000000010'") == 1 ]]
# Two different request identities competing for the same hostname: exactly one wins.
psql_control -At -c "SELECT record_workspace_proposal('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013','race-slug','free',1,'managed')" > "$RUNNER_TEMP/isusu-slug-one" 2>&1 & first=$!
psql_control -At -c "SELECT record_workspace_proposal('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000015','race-slug','free',1,'managed')" > "$RUNNER_TEMP/isusu-slug-two" 2>&1 & second=$!
first_status=0; second_status=0
wait "$first" || first_status=$?
wait "$second" || second_status=$?
[[ $(( (first_status==0) + (second_status==0) )) == 1 ]]
[[ $(psql_control -At -c "SELECT count(*) FROM workspace_request WHERE slug='race-slug'") == 1 ]]
[[ $(psql_control -At -c "SELECT count(*) FROM subscription_proposal s JOIN workspace_request w ON w.id=s.workspace_request_id WHERE w.slug='race-slug'") == 1 ]]
echo 'Concurrent exact replay and duplicate hostname race verified'
