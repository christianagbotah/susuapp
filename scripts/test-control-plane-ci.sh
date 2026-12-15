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
# Rehearse provisioning from the durable synthetic request using the disposable cluster.
# No actual subscription activation, live DNS or VPS changes.
instance=$(psql_control -At -c "SELECT instance_code FROM workspace_request WHERE slug='race-replay'")
[[ $instance == race_replay ]]
database="isusupro_$instance"; runtime="${database}_app"; migration="${database}_migration"
[[ $(psql_control -At -c "SELECT database_name FROM workspace_request WHERE slug='race-replay'") == "$database" ]]
psql_control <<SQL
REVOKE CONNECT ON DATABASE isusu_ci_control_plane FROM PUBLIC;
CREATE ROLE $runtime LOGIN PASSWORD 'ci-workspace-runtime-fixture' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE $migration LOGIN PASSWORD 'ci-workspace-migration-fixture' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE DATABASE $database OWNER $migration;
REVOKE CONNECT ON DATABASE $database FROM PUBLIC;
GRANT CONNECT ON DATABASE $database TO $runtime;
SQL
DATABASE_URL="postgresql://$migration:ci-workspace-migration-fixture@127.0.0.1:5432/$database?schema=public" npx prisma migrate deploy --schema prisma/postgresql/schema.postgresql.ci.prisma
# Apply data privileges without making the runtime role a database or table owner.
docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d "$database" <<SQL
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO $runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO $runtime;
REVOKE ALL ON TABLE public._prisma_migrations FROM $runtime;
SQL
runtime_query(){ docker exec -e PGPASSWORD=ci-workspace-runtime-fixture "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -At -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$runtime" -d "$1" -c "$2"; }
[[ $(runtime_query "$database" 'SELECT count(*) FROM public."User"') == 0 ]]
if runtime_query isusu_ci_control_plane 'SELECT 1' >/dev/null 2>&1; then echo 'Workspace runtime unexpectedly accessed control plane'; exit 1; fi
if runtime_query isusupro_qa_one 'SELECT 1' >/dev/null 2>&1; then echo 'Workspace runtime unexpectedly accessed another institution'; exit 1; fi
if runtime_query "$database" 'SELECT count(*) FROM public._prisma_migrations' >/dev/null 2>&1; then echo 'Workspace runtime unexpectedly accessed migration metadata'; exit 1; fi
if runtime_query "$database" 'CREATE TABLE public.unexpected (id integer)' >/dev/null 2>&1; then echo 'Workspace runtime unexpectedly has DDL privileges'; exit 1; fi
log=$(mktemp "$RUNNER_TEMP/isusu-workspace.XXXXXX")
NODE_ENV=production ISUSU_DEPLOYMENT_CLASS=synthetic_preview ISUSU_INSTANCE_CODE="$instance" API_BIND_HOST=127.0.0.1 PORT=4401 DATABASE_URL="postgresql://$runtime:ci-workspace-runtime-fixture@127.0.0.1:5432/$database?schema=public" node dist/main.js > "$log" 2>&1 & pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for i in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:4401/api/v1/health >/dev/null 2>&1; then break; fi
  kill -0 "$pid" 2>/dev/null || { echo 'Requested workspace failed isolated startup'; exit 1; }
  sleep 1
done
curl -fsS http://127.0.0.1:4401/api/v1/health >/dev/null
[[ $(psql_control -At -c "SELECT status FROM workspace_request WHERE slug='race-replay'") == requested ]]
[[ $(psql_control -At -c "SELECT s.status FROM subscription_proposal s JOIN workspace_request w ON w.id=s.workspace_request_id WHERE w.slug='race-replay'") == pending_approval ]]
echo 'Request-derived workspace rehearsal: separate migration and runtime identities, empty migrated schema, healthy isolated API, denied cross-access, no activation'

psql_control < "$root/control-plane/migrations/003_workspace_dns_intents.sql"
psql_control <<'SQL'
DO $$ DECLARE r uuid:='00000000-0000-4000-8000-000000000003'; i uuid:='00000000-0000-4000-8000-000000000020'; BEGIN
IF record_dns_intent(i,r)<>i OR record_dns_intent(i,r)<>i THEN RAISE EXCEPTION 'DNS intent replay differs'; END IF;
IF (SELECT hostname FROM workspace_dns_intent WHERE id=i)<>'sample-three-isusu.lightworldtech.com' THEN RAISE EXCEPTION 'Incorrect managed hostname'; END IF;
BEGIN PERFORM record_dns_intent('00000000-0000-4000-8000-000000000021',r); RAISE EXCEPTION 'Conflicting intent accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE workspace_dns_intent SET state='created' WHERE id=i; RAISE EXCEPTION 'Unauthorized state accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN PERFORM record_dns_intent('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000001'); RAISE EXCEPTION 'Missing subscription proposal accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
PERFORM record_workspace_proposal('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000024','client-fixture','enterprise',3,'client');
BEGIN PERFORM record_dns_intent('00000000-0000-4000-8000-000000000025','00000000-0000-4000-8000-000000000023'); RAISE EXCEPTION 'Client-hosted workspace accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
echo 'Managed DNS intent identity, matched proposal, immutable hostname and activation lock verified'

psql_control < "$root/control-plane/migrations/004_workspace_allocations.sql"
psql_control <<'SQL'
DO $$ DECLARE r uuid:='00000000-0000-4000-8000-000000000003'; a uuid:='00000000-0000-4000-8000-000000000030'; b uuid:='00000000-0000-4000-8000-000000000031'; r2 uuid:='00000000-0000-4000-8000-000000000010'; rev text:=repeat('a',40); BEGIN
IF record_workspace_allocation(a,r,rev,20001,20002)<>a OR record_workspace_allocation(a,r,rev,20001,20002)<>a THEN RAISE EXCEPTION 'Allocation replay mismatch'; END IF;
IF (SELECT count(*) FROM workspace_port_reservation WHERE allocation_id=a)<>2 THEN RAISE EXCEPTION 'Port allocation incomplete'; END IF;
BEGIN PERFORM record_workspace_allocation(a,r,rev,20003,20002); RAISE EXCEPTION 'Changed allocation accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
PERFORM record_dns_intent('00000000-0000-4000-8000-000000000032',r2);
BEGIN PERFORM record_workspace_allocation(b,r2,rev,20002,20003); RAISE EXCEPTION 'Cross-service port collision accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
IF EXISTS(SELECT 1 FROM workspace_allocation WHERE id=b) OR EXISTS(SELECT 1 FROM workspace_port_reservation WHERE port=20003) THEN RAISE EXCEPTION 'Partial allocation persisted'; END IF;
IF record_workspace_allocation(b,r2,rev,20003,20004)<>b THEN RAISE EXCEPTION 'Second allocation failed'; END IF;
BEGIN UPDATE workspace_allocation SET status='active' WHERE id=a; RAISE EXCEPTION 'Activation allowed'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
echo 'Persistent workspace allocation: exact replay, cross-service port uniqueness and atomic rollback verified'

psql_control < "$root/control-plane/migrations/005_package_features.sql"
psql_control <<'SQL'
DO $$ BEGIN
IF (SELECT array_agg(n ORDER BY ordinal) FROM (SELECT p.plan_id,CASE p.plan_id WHEN 'free' THEN 1 WHEN 'starter' THEN 2 WHEN 'growth' THEN 3 WHEN 'professional' THEN 4 ELSE 5 END ordinal,count(f.feature) n FROM package_revision p JOIN package_feature_revision f USING(catalog_version,plan_id) GROUP BY p.plan_id) x)<>ARRAY[6,8,11,12,14]::bigint[] THEN RAISE EXCEPTION 'Package feature matrix differs'; END IF;
IF EXISTS(SELECT 1 FROM package_feature_revision WHERE plan_id IN ('free','starter') AND feature IN ('sms','payroll')) THEN RAISE EXCEPTION 'Restricted feature leaked'; END IF;
IF EXISTS(SELECT 1 FROM package_revision p WHERE NOT EXISTS(SELECT 1 FROM package_feature_revision f WHERE f.catalog_version=p.catalog_version AND f.plan_id=p.plan_id AND f.feature='audit_security')) THEN RAISE EXCEPTION 'Mandatory security missing'; END IF;
IF NOT EXISTS(SELECT 1 FROM proposed_workspace_entitlements WHERE slug='sample-three' AND plan_id='growth' AND max_branches=5 AND 'sms'=ANY(proposed_features) AND NOT ('payroll'=ANY(proposed_features)) AND activation_allowed=false) THEN RAISE EXCEPTION 'Incorrect proposal snapshot'; END IF;
BEGIN INSERT INTO package_feature_revision VALUES('proposal-2026-11-30-v1','free','payroll'); RAISE EXCEPTION 'Feature mutation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM package_feature_revision WHERE plan_id='free' AND feature='audit_security'; RAISE EXCEPTION 'Mandatory safety feature removed'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
echo 'Immutable proposed feature matrix and non-activating workspace entitlement view verified'

psql_control < "$root/control-plane/migrations/006_provisioning_rehearsal.sql"
psql_control <<'SQL'
DO $$ DECLARE a uuid:='00000000-0000-4000-8000-000000000030'; t uuid:='00000000-0000-4000-8000-000000000040'; n uuid:='00000000-0000-4000-8000-000000000041'; h text:=repeat('a',64); BEGIN
IF claim_workspace_rehearsal_step(n,a,2)<>'dependency_unverified' THEN RAISE EXCEPTION 'Stage skipped'; END IF;
IF claim_workspace_rehearsal_step(t,a,1)<>'claimed' OR claim_workspace_rehearsal_step(n,a,1)<>'attempt_unresolved' THEN RAISE EXCEPTION 'Claim/replay incorrect'; END IF;
IF finish_workspace_rehearsal_step(t,'verified_fixture',h)<>'verified_fixture' OR claim_workspace_rehearsal_step(n,a,1)<>'verified_fixture' THEN RAISE EXCEPTION 'Verified replay incorrect'; END IF;
IF claim_workspace_rehearsal_step(n,a,2)<>'claimed' OR finish_workspace_rehearsal_step(n,'review_required',h)<>'review_required' THEN RAISE EXCEPTION 'Review recording failed'; END IF;
IF claim_workspace_rehearsal_step('00000000-0000-4000-8000-000000000042',a,3)<>'dependency_unverified' THEN RAISE EXCEPTION 'Review bypassed'; END IF;
BEGIN PERFORM finish_workspace_rehearsal_step(n,'verified_fixture',h); RAISE EXCEPTION 'Rehearsal evidence overwritten'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
echo 'Durable ordered rehearsal claim and terminal evidence checks verified'

psql_control < "$root/control-plane/migrations/007_workspace_overview.sql"
psql_control <<'SQL'
DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM workspace_rehearsal_overview WHERE slug='sample-three' AND rehearsal_status='review_required' AND verified_stages=1 AND NOT activation_allowed) THEN RAISE EXCEPTION 'Review state lost'; END IF;
IF NOT EXISTS(SELECT 1 FROM workspace_rehearsal_overview WHERE slug='race-replay' AND rehearsal_status='rehearsal_pending' AND verified_stages=0) THEN RAISE EXCEPTION 'Pending state lost'; END IF;
IF NOT EXISTS(SELECT 1 FROM workspace_rehearsal_overview WHERE slug='client-fixture' AND hosting='client' AND hostname IS NULL AND rehearsal_status='allocation_pending') THEN RAISE EXCEPTION 'Client-hosted request lost'; END IF;
IF EXISTS(SELECT 1 FROM workspace_rehearsal_overview WHERE activation_allowed) THEN RAISE EXCEPTION 'Unexpected activation'; END IF;
END $$;
SQL
echo 'Private workspace overview reports pending, review and client-hosted requests without activation'

psql_control < "$root/control-plane/migrations/008_subscription_month_quotes.sql"
psql_control <<'SQL'
DO $$ DECLARE s uuid:='00000000-0000-4000-8000-000000000004'; q uuid:='00000000-0000-4000-8000-000000000050'; n uuid:='00000000-0000-4000-8000-000000000051'; BEGIN
IF record_subscription_month_quote(q,s,DATE '2026-12-01')<>q OR record_subscription_month_quote(q,s,DATE '2026-12-01')<>q THEN RAISE EXCEPTION 'Quote replay differs'; END IF;
IF NOT EXISTS(SELECT 1 FROM subscription_month_quote WHERE id=q AND monthly_p=39900 AND period_end=DATE '2027-01-01' AND status='proposed') THEN RAISE EXCEPTION 'Incorrect immutable quote'; END IF;
BEGIN PERFORM record_subscription_month_quote(n,s,DATE '2026-12-01'); RAISE EXCEPTION 'Duplicate month accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN PERFORM record_subscription_month_quote(n,s,DATE '2027-01-15'); RAISE EXCEPTION 'Partial calendar month accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF record_subscription_month_quote(n,s,DATE '2027-01-01')<>n THEN RAISE EXCEPTION 'Next month quote unavailable'; END IF;
BEGIN UPDATE subscription_month_quote SET monthly_p=1 WHERE id=q; RAISE EXCEPTION 'Quote price modified'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE subscription_month_quote SET status='paid' WHERE id=q; RAISE EXCEPTION 'Unverified payment accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN PERFORM record_subscription_month_quote('00000000-0000-4000-8000-000000000052','00000000-0000-4000-8000-000000000024',DATE '2026-12-01'); RAISE EXCEPTION 'Enterprise price fabricated'; EXCEPTION WHEN check_violation THEN NULL; END;
IF (SELECT status FROM subscription_proposal WHERE id=s)<>'pending_approval' THEN RAISE EXCEPTION 'Quote activated subscription'; END IF;
END $$;
SQL
echo 'Versioned monthly subscription quotes: exact price, unique period, replay, renewal proposal and disabled activation verified'

psql_control < "$root/control-plane/migrations/009_subscription_checkout_evidence.sql"
psql_control <<'SQL'
DO $$ DECLARE q uuid:='00000000-0000-4000-8000-000000000050'; i uuid:='00000000-0000-4000-8000-000000000060'; r text:='ISU-SUB-'||repeat('A',24); BEGIN
IF claim_subscription_checkout(i,q,r)<>'new_claim' OR claim_subscription_checkout(i,q,r)<>'claimed' THEN RAISE EXCEPTION 'Claim replay failed'; END IF;
BEGIN PERFORM claim_subscription_alert(i,'sms'); RAISE EXCEPTION 'Unverified alert accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF mark_subscription_checkout(i,'checkout_ready')<>'checkout_ready' THEN RAISE EXCEPTION 'Checkout state failed'; END IF;
BEGIN PERFORM verify_subscription_fixture(i,r,'fixture-txn',1,1,NULL,NULL); RAISE EXCEPTION 'Wrong amount accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF verify_subscription_fixture(i,r,'fixture-txn',39900,40000,100,39900)<>'verified_fixture' THEN RAISE EXCEPTION 'Verification failed'; END IF;
IF verify_subscription_fixture(i,r,'fixture-txn',39900,40000,100,39900)<>'verified_fixture' THEN RAISE EXCEPTION 'Verification replay failed'; END IF;
BEGIN PERFORM verify_subscription_fixture(i,r,'fixture-other',39900,39900,NULL,NULL); RAISE EXCEPTION 'Conflicting replay accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF claim_subscription_alert(i,'sms')<>'new_claim' OR claim_subscription_alert(i,'sms')<>'claimed' OR finish_subscription_alert(i,'sms','accepted_fixture')<>'accepted_fixture' OR claim_subscription_alert(i,'sms')<>'accepted_fixture' THEN RAISE EXCEPTION 'SMS replay failed'; END IF;
IF claim_subscription_alert(i,'email')<>'new_claim' OR finish_subscription_alert(i,'email','accepted_fixture')<>'accepted_fixture' THEN RAISE EXCEPTION 'Email evidence failed'; END IF;
IF EXISTS(SELECT 1 FROM subscription_proposal WHERE status<>'pending_approval') THEN RAISE EXCEPTION 'Fixture activated subscription'; END IF;
END $$;
SQL
echo 'Subscription checkout claims, verified fixture evidence and notification replay protection passed'

psql_control < "$root/control-plane/migrations/010_subscription_otp_evidence.sql"
psql_control <<'SQL'
DO $$ DECLARE q uuid:='00000000-0000-4000-8000-000000000050'; o uuid:='00000000-0000-4000-8000-000000000061'; e uuid:='00000000-0000-4000-8000-000000000062'; d text:=repeat('a',64); h text:=repeat('b',64); BEGIN
IF issue_subscription_otp(o,q,'sms',d,h)<>o THEN RAISE EXCEPTION 'OTP issue failed'; END IF;
BEGIN PERFORM issue_subscription_otp(e,q,'sms',d,h); RAISE EXCEPTION 'Resend cooldown bypassed'; EXCEPTION WHEN check_violation THEN NULL; END;
IF consume_subscription_otp(o,q,'email',d,h) THEN RAISE EXCEPTION 'Cross-channel OTP accepted'; END IF;
IF consume_subscription_otp(o,q,'sms',d,repeat('c',64)) THEN RAISE EXCEPTION 'Wrong OTP accepted'; END IF;
IF NOT consume_subscription_otp(o,q,'sms',d,h) OR consume_subscription_otp(o,q,'sms',d,h) THEN RAISE EXCEPTION 'OTP single-use failed'; END IF;
IF issue_subscription_otp(e,q,'email',d,h)<>e THEN RAISE EXCEPTION 'Email issue failed'; END IF;
FOR n IN 1..5 LOOP IF consume_subscription_otp(e,q,'email',d,repeat('c',64)) THEN RAISE EXCEPTION 'Wrong OTP accepted'; END IF; END LOOP;
IF consume_subscription_otp(e,q,'email',d,h) THEN RAISE EXCEPTION 'Locked OTP accepted'; END IF;
END $$;
SQL
echo 'Subscription OTP binding, resend cooldown, single use and five-attempt lock passed'

psql_control < "$root/control-plane/migrations/011_subscription_checkout_authorization.sql"
psql_control <<'SQL'
DO $$ DECLARE q uuid:='00000000-0000-4000-8000-000000000050'; a uuid:='00000000-0000-4000-8000-000000000080'; c uuid:='00000000-0000-4000-8000-000000000081'; r text:='ISU-BIL-'||repeat('D',24); h text:=repeat('a',64); BEGIN
BEGIN PERFORM record_collection_approval(a,q,1,h,now()+interval '1 hour'); RAISE EXCEPTION 'Wrong price approved'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN PERFORM record_collection_approval(a,q,39900,h,now()+interval '25 hours'); RAISE EXCEPTION 'Overlong approval accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF record_collection_approval(a,q,39900,h,now()+interval '1 hour')<>a THEN RAISE EXCEPTION 'Approval failed'; END IF;
IF claim_approved_collection(c,a,r)<>'new_claim' OR claim_approved_collection(c,a,r)<>'claimed' THEN RAISE EXCEPTION 'Claim replay failed'; END IF;
BEGIN PERFORM claim_approved_collection('00000000-0000-4000-8000-000000000082',a,r); RAISE EXCEPTION 'Second claim accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF record_collection_checkout(c,'test-session')<>'checkout_ready' THEN RAISE EXCEPTION 'Checkout evidence failed'; END IF;
BEGIN PERFORM record_collection_payment(c,r,'fixture-fake',39900,39900,0,39900,'card'); RAISE EXCEPTION 'Fixture payment promoted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN PERFORM record_collection_payment(c,r,'test-only-txn',39900,39800,0,39800,'card'); RAISE EXCEPTION 'Wrong amount accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF record_collection_payment(c,r,'test-only-txn',39900,40000,100,39900,'mobilemoney')<>'verified_payment' OR record_collection_payment(c,r,'test-only-txn',39900,40000,100,39900,'mobilemoney')<>'verified_payment' THEN RAISE EXCEPTION 'Payment evidence replay failed'; END IF;
BEGIN PERFORM record_collection_payment(c,r,'different-test-txn',39900,40000,100,39900,'mobilemoney'); RAISE EXCEPTION 'Conflicting evidence accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE subscription_collection_approval SET approved_amount_p=1 WHERE id=a; RAISE EXCEPTION 'Approval changed'; EXCEPTION WHEN check_violation THEN NULL; END;
IF EXISTS(SELECT 1 FROM subscription_proposal WHERE status<>'pending_approval') OR EXISTS(SELECT 1 FROM workspace_rehearsal_overview WHERE activation_allowed) THEN RAISE EXCEPTION 'Payment activated workspace'; END IF;
END $$;
SQL
echo 'Collection approval, exact quote, once-only checkout, payment evidence and non-activation guards verified'
# Only on the disposable real PostgreSQL cluster: two competing workers, one provider claim.
psql_control -At -c "SELECT record_collection_approval('00000000-0000-4000-8000-000000000083','00000000-0000-4000-8000-000000000051',39900,repeat('b',64),now()+interval '1 hour')" >/dev/null
claim="SELECT claim_approved_collection('00000000-0000-4000-8000-000000000084','00000000-0000-4000-8000-000000000083','ISU-BIL-'||repeat('E',24))"
psql_control -At -c "$claim" > "$RUNNER_TEMP/isusu-collection-one" & first=$!
psql_control -At -c "$claim" > "$RUNNER_TEMP/isusu-collection-two" & second=$!
wait "$first"; wait "$second"
[[ $(cat "$RUNNER_TEMP/isusu-collection-one" "$RUNNER_TEMP/isusu-collection-two" | sort | tr '\n' ' ') == 'claimed new_claim ' ]]
[[ $(psql_control -At -c "SELECT count(*) FROM subscription_collection_claim WHERE approval_id='00000000-0000-4000-8000-000000000083'") == 1 ]]
[[ $(psql_control -At -c "SELECT has_function_privilege('$runtime','claim_approved_collection(uuid,uuid,text)','EXECUTE') OR has_function_privilege('$runtime','record_collection_payment(uuid,text,text,integer,integer,integer,integer,text)','EXECUTE') OR has_table_privilege('$runtime','subscription_collection_approval','SELECT') OR has_table_privilege('$runtime','subscription_collection_claim','INSERT')") == f ]]
echo 'Concurrent commercial claim and institution-role privilege denial verified'

psql_control < "$root/control-plane/migrations/012_subscriber_access.sql"
psql_control <<'SQL'
DO $$ DECLARE a uuid:='00000000-0000-4000-8000-000000000090'; b uuid:='00000000-0000-4000-8000-000000000091'; p uuid:='00000000-0000-4000-8000-000000000004'; q uuid:='00000000-0000-4000-8000-000000000011'; t text:=repeat('a',64); s text:=repeat('b',64); x text:=repeat('c',64); y text:=repeat('d',64); result jsonb; BEGIN
IF record_subscriber_account(a,p,t)<>a OR record_subscriber_account(a,p,t)<>a THEN RAISE EXCEPTION 'Account replay failed'; END IF;
IF record_subscriber_account(b,q,t)<>b THEN RAISE EXCEPTION 'Second account failed'; END IF;
IF NOT issue_subscriber_invitation(a,t) OR NOT redeem_subscriber_invitation(t,s) OR redeem_subscriber_invitation(t,x) THEN RAISE EXCEPTION 'Invitation single-use failed'; END IF;
IF read_subscriber_portal(t) IS NOT NULL OR read_subscriber_portal(x) IS NOT NULL THEN RAISE EXCEPTION 'Unissued session accepted'; END IF;
result:=read_subscriber_portal(s);
IF result->>'institution'<>'sample-three' OR result->>'plan'<>'growth' OR jsonb_array_length(result->'quotes')<>2 OR result->>'activation'<>'disabled' THEN RAISE EXCEPTION 'Subscriber snapshot mismatch'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(result->'quotes') row WHERE (row->>'amountP')::int<>39900) OR result::text LIKE '%transaction_id%' OR result::text LIKE '%contact_review_sha256%' THEN RAISE EXCEPTION 'Unexpected subscriber data'; END IF;
IF NOT issue_subscriber_invitation(b,x) OR NOT redeem_subscriber_invitation(x,y) THEN RAISE EXCEPTION 'Second login failed'; END IF;
IF read_subscriber_portal(y)->>'institution'<>'race-replay' OR jsonb_array_length(read_subscriber_portal(y)->'quotes')<>0 THEN RAISE EXCEPTION 'Cross-account access'; END IF;
IF NOT revoke_subscriber_session(s) THEN RAISE EXCEPTION 'Logout failed'; END IF;
IF read_subscriber_portal(s) IS NOT NULL THEN RAISE EXCEPTION 'Revoked session accepted'; END IF;
IF NOT revoke_subscriber_account(b) THEN RAISE EXCEPTION 'Revocation failed'; END IF;
IF read_subscriber_portal(y) IS NOT NULL OR issue_subscriber_invitation(b,repeat('e',64)) THEN RAISE EXCEPTION 'Revoked account accepted'; END IF;
END $$;
SQL
echo 'Restricted subscriber access: invitation consumption, scoped quotes, logout and account revocation verified'
[[ $(psql_control -At -c "SELECT has_function_privilege('$runtime','record_subscriber_account(uuid,uuid,text)','EXECUTE') OR has_function_privilege('$runtime','issue_subscriber_invitation(uuid,text)','EXECUTE') OR has_function_privilege('$runtime','redeem_subscriber_invitation(text,text)','EXECUTE') OR has_function_privilege('$runtime','read_subscriber_portal(text)','EXECUTE') OR has_function_privilege('$runtime','revoke_subscriber_session(text)','EXECUTE') OR has_table_privilege('$runtime','subscriber_account','SELECT') OR has_table_privilege('$runtime','subscriber_session','INSERT')") == f ]]
echo 'Institution runtime role cannot manage or read subscriber access evidence'

psql_control < "$root/control-plane/migrations/013_subscription_renewal.sql"
psql_control <<'SQL'
DO $$ DECLARE p uuid:='00000000-0000-4000-8000-000000000004'; r jsonb; a uuid:='00000000-0000-4000-8000-000000000090'; current_day date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; BEGIN
-- Test historical clock boundaries only in this disposable database.
UPDATE subscription_collection_claim SET verified_at=TIMESTAMPTZ '2026-12-01 01:00:00+00' WHERE id='00000000-0000-4000-8000-000000000081';
r:=subscription_renewal_snapshot(p,DATE '2026-12-18');
IF r->>'state'<>'active' OR r->>'reminder'<>'before_14' OR r->>'expiresOn'<>'2027-01-01' THEN RAISE EXCEPTION 'Reminder boundary failed'; END IF;
r:=subscription_renewal_snapshot(p,DATE '2027-01-07');
IF r->>'state'<>'grace' OR r->>'graceEndsOn'<>'2027-01-08' OR r->>'reminder'<>'grace_6' THEN RAISE EXCEPTION 'Grace boundary failed'; END IF;
r:=subscription_renewal_snapshot(p,DATE '2027-01-08');
IF r->>'state'<>'suspended' OR r->>'activation'<>'not_granted' THEN RAISE EXCEPTION 'Suspension policy failed'; END IF;
IF claim_subscription_renewal_notice(p,DATE '2027-01-02','expired','sms')<>'not_due' THEN RAISE EXCEPTION 'Incorrect expiry claimed'; END IF;
IF NOT issue_subscriber_invitation(a,repeat('f',64)) OR NOT redeem_subscriber_invitation(repeat('f',64),repeat('9',64)) THEN RAISE EXCEPTION 'Portal access fixture failed'; END IF;
IF read_subscriber_portal_with_renewal(repeat('9',64))->'renewal' IS DISTINCT FROM subscription_renewal_snapshot(p,current_day) THEN RAISE EXCEPTION 'Session renewal mismatch'; END IF;
IF read_subscriber_portal_with_renewal(repeat('8',64)) IS NOT NULL THEN RAISE EXCEPTION 'Unauthenticated renewal access'; END IF;
END $$;
-- Exercise once-only notice claims on a currently due, disposable subscription.
DO $$ DECLARE p uuid:='00000000-0000-4000-8000-000000000095'; w uuid:='00000000-0000-4000-8000-000000000094'; q uuid:='00000000-0000-4000-8000-000000000096'; a uuid:='00000000-0000-4000-8000-000000000097'; c uuid:='00000000-0000-4000-8000-000000000098'; subscriber uuid:='00000000-0000-4000-8000-000000000099'; today date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; month_start date; expiry date; stage text; r jsonb; BEGIN
month_start:=(date_trunc('month',today::timestamp)-interval '1 month')::date;
IF month_start BETWEEN DATE '2026-11-01' AND DATE '2100-12-01' THEN
PERFORM record_workspace_proposal(w,p,'renewal-fixture','growth',5,'managed');
PERFORM record_subscription_month_quote(q,p,month_start);
PERFORM record_collection_approval(a,q,39900,repeat('c',64),now()+interval '1 hour');
PERFORM claim_approved_collection(c,a,'ISU-BIL-'||repeat('F',24));
PERFORM record_collection_payment(c,'ISU-BIL-'||repeat('F',24),'test-renewal-transaction',39900,39900,0,39900,'card');
PERFORM record_subscriber_account(subscriber,p,repeat('c',64));
r:=subscription_renewal_snapshot(p,today); expiry:=(r->>'expiresOn')::date;stage:=r->>'reminder';
IF stage IS NULL OR claim_subscription_renewal_notice(p,expiry,stage,'sms')<>'new_claim' THEN RAISE EXCEPTION 'Due notice claim failed'; END IF;
IF claim_subscription_renewal_notice(p,expiry,stage,'sms')<>'claimed' THEN RAISE EXCEPTION 'Duplicate SMS claim'; END IF;
IF finish_subscription_renewal_notice(p,expiry,stage,'sms','provider_accepted')<>'provider_accepted' THEN RAISE EXCEPTION 'Notice resolution failed'; END IF;
IF claim_subscription_renewal_notice(p,expiry,stage,'sms')<>'provider_accepted' THEN RAISE EXCEPTION 'Notification replay failed'; END IF;
IF claim_subscription_renewal_notice(p,expiry,stage,'email')<>'new_claim' THEN RAISE EXCEPTION 'Separate email claim failed'; END IF;
PERFORM revoke_subscriber_account(subscriber);
IF claim_subscription_renewal_notice(p,expiry,stage,'email')<>'not_due' THEN RAISE EXCEPTION 'Revoked account remains eligible'; END IF;
END IF;
END $$;
SQL
[[ $(psql_control -At -c "SELECT has_function_privilege('$runtime','claim_subscription_renewal_notice(uuid,date,text,text)','EXECUTE') OR has_function_privilege('$runtime','read_subscriber_portal_with_renewal(text)','EXECUTE') OR has_table_privilege('$runtime','subscription_renewal_notice','SELECT,INSERT')") == f ]]
echo 'Renewal reminder once-only evidence and revoked recipient denial verified'

psql_control < "$root/control-plane/migrations/014_subscriber_checkout.sql"
psql_control <<'SQL'
DO $$ DECLARE p uuid:='00000000-0000-4000-8000-000000000004'; q uuid:='00000000-0000-4000-8000-000000000100'; a uuid:='00000000-0000-4000-8000-000000000101'; i uuid:='00000000-0000-4000-8000-000000000102'; r text:='ISU-BIL-'||repeat('1',24); s text:=repeat('9',64); result jsonb; m date; BEGIN
m:=greatest(DATE '2027-02-01',(date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC')+interval '2 months')::date);
PERFORM record_subscription_month_quote(q,p,m);
PERFORM record_collection_approval(a,q,39900,repeat('a',64),clock_timestamp()+interval '1 hour');
IF request_subscriber_checkout(repeat('8',64),q,i,r)<>'unavailable' THEN RAISE EXCEPTION 'Unauthenticated checkout'; END IF;
IF request_subscriber_checkout(s,q,i,r)<>'queued' OR request_subscriber_checkout(s,q,'00000000-0000-4000-8000-000000000103','ISU-BIL-'||repeat('2',24))<>'queued' THEN RAISE EXCEPTION 'Request replay failed'; END IF;
IF read_subscriber_receipt(s,q) IS NOT NULL THEN RAISE EXCEPTION 'Unpaid receipt accepted'; END IF;
result:=take_subscriber_checkout(i);
IF result->>'claimId'<>i::text OR result->>'approvalId'<>a::text OR result->>'reference'<>r OR take_subscriber_checkout(i) IS NOT NULL THEN RAISE EXCEPTION 'Queue claim failed'; END IF;
BEGIN PERFORM finish_subscriber_checkout(i,'processed'); RAISE EXCEPTION 'Unverified checkout completion'; EXCEPTION WHEN check_violation THEN NULL; END;
IF claim_approved_collection(i,a,r)<>'new_claim' OR record_collection_checkout(i,'test-session-014')<>'checkout_ready' OR finish_subscriber_checkout(i,'processed')<>'processed' THEN RAISE EXCEPTION 'Checkout completion failed'; END IF;
result:=read_subscriber_checkout_portal(s);
IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(result->'quotes') x WHERE x->>'quoteId'=q::text AND x->>'checkoutId'='test-session-014' AND x->>'paymentState'='checkout_ready') THEN RAISE EXCEPTION 'Portal checkout evidence missing'; END IF;
IF record_collection_payment(i,r,'test-only-txn-014',39900,40000,100,39900,'card')<>'verified_payment' THEN RAISE EXCEPTION 'Payment proof failed'; END IF;
result:=read_subscriber_receipt(s,q);
IF result->>'reference'<>r OR (result->>'grossP')::int<>40000 OR (result->>'netP')::int<>39900 OR result->>'status'<>'verified_payment' THEN RAISE EXCEPTION 'Receipt mismatch'; END IF;
IF read_subscriber_receipt(repeat('8',64),q) IS NOT NULL OR read_subscriber_checkout_portal(repeat('8',64)) IS NOT NULL THEN RAISE EXCEPTION 'Unauthorized receipt or checkout access'; END IF;
-- A different valid account must also be denied.
PERFORM record_workspace_proposal('00000000-0000-4000-8000-000000000104','00000000-0000-4000-8000-000000000105','checkout-isolation','starter',3,'managed');
PERFORM record_subscriber_account('00000000-0000-4000-8000-000000000106','00000000-0000-4000-8000-000000000105',repeat('2',64));
PERFORM issue_subscriber_invitation('00000000-0000-4000-8000-000000000106',repeat('3',64));
IF NOT redeem_subscriber_invitation(repeat('3',64),repeat('4',64)) THEN RAISE EXCEPTION 'Second account login failed'; END IF;
IF read_subscriber_receipt(repeat('4',64),q) IS NOT NULL OR request_subscriber_checkout(repeat('4',64),q,i,r)<>'unavailable' OR jsonb_array_length(read_subscriber_checkout_portal(repeat('4',64))->'quotes')<>0 THEN RAISE EXCEPTION 'Cross-institution data access'; END IF;
END $$;
SQL
[[ $(psql_control -At -c "SELECT has_function_privilege('$runtime','request_subscriber_checkout(text,uuid,uuid,text)','EXECUTE') OR has_function_privilege('$runtime','take_subscriber_checkout(uuid)','EXECUTE') OR has_function_privilege('$runtime','read_subscriber_receipt(text,uuid)','EXECUTE') OR has_table_privilege('$runtime','subscriber_checkout_request','SELECT,INSERT')") == f ]]
echo 'Scoped checkout requests, once-only worker claims and verified receipts passed'

psql_control < "$root/control-plane/migrations/015_workspace_dns_rehearsal.sql"
psql_control <<'SQL'
DO $$ DECLARE a uuid:='00000000-0000-4000-8000-000000000030'; w uuid:='00000000-0000-4000-8000-000000000003'; i uuid:='00000000-0000-4000-8000-000000000110'; d text:=repeat('a',64); h text:='sample-three-isusu.lightworldtech.com'; o text:='isusu-origin.lightworldtech.com'; BEGIN
IF claim_workspace_dns_fixture(i,a,w,h,o,'reconcile','fixture-original',d)<>'claimed' THEN RAISE EXCEPTION 'DNS claim failed'; END IF;
IF claim_workspace_dns_fixture(i,a,w,h,o,'reconcile','fixture-original',d)<>'already_claimed' OR claim_workspace_dns_fixture(i,a,w,h,o,'create',NULL,d)<>'review_required' THEN RAISE EXCEPTION 'DNS duplicate claim'; END IF;
BEGIN PERFORM claim_workspace_dns_fixture(i,a,w,'wrong-isusu.lightworldtech.com',o,'create',NULL,d); RAISE EXCEPTION 'Wrong hostname accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF mark_workspace_dns_fixture_dispatch(i,d)<>'review_required' THEN RAISE EXCEPTION 'Adoption dispatch accepted'; END IF;
BEGIN PERFORM finish_workspace_dns_fixture(i,d,'verified_fixture','fixture-replacement',d); RAISE EXCEPTION 'Wrong adoption'; EXCEPTION WHEN check_violation THEN NULL; END;
IF finish_workspace_dns_fixture(i,d,'verified_fixture','fixture-original',d)<>'verified_fixture' THEN RAISE EXCEPTION 'DNS receipt failed'; END IF;
BEGIN UPDATE workspace_dns_rehearsal_receipt SET record_id='fixture-other' WHERE claim_id=i; RAISE EXCEPTION 'Mutable DNS receipt'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN PERFORM finish_workspace_dns_fixture(i,d,'review_required',NULL,d); RAISE EXCEPTION 'Terminal evidence overwritten'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN TRUNCATE workspace_dns_rehearsal_receipt; RAISE EXCEPTION 'Truncated DNS receipts'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
[[ $(psql_control -At -c "SELECT has_function_privilege('$runtime','claim_workspace_dns_fixture(uuid,uuid,uuid,text,text,text,text,text)','EXECUTE') OR has_function_privilege('$runtime','finish_workspace_dns_fixture(uuid,text,text,text,text)','EXECUTE') OR has_function_privilege('$runtime','mark_workspace_dns_fixture_dispatch(uuid,text)','EXECUTE') OR has_table_privilege('$runtime','workspace_dns_rehearsal_dispatch','SELECT,INSERT') OR has_table_privilege('$runtime','workspace_dns_rehearsal_claim','SELECT,INSERT')") == f ]]
echo 'Synthetic DNS durable claim, exact adoption, immutable receipts and runtime access denial verified'

psql_control < "$root/control-plane/migrations/016_reserved_infrastructure_slugs.sql"
psql_control <<'SQL'
DO $$ DECLARE s text; BEGIN
 FOREACH s IN ARRAY ARRAY['origin','saas','ci','dist'] LOOP
  BEGIN
   PERFORM record_workspace_proposal('00000000-0000-4000-8000-000000000120','00000000-0000-4000-8000-000000000121',s,'free',1,'managed');
   RAISE EXCEPTION 'Reserved infrastructure slug accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
 END LOOP;
 IF EXISTS(SELECT 1 FROM workspace_request WHERE slug IN ('origin','saas','ci','dist')) OR EXISTS(SELECT 1 FROM subscription_proposal WHERE id='00000000-0000-4000-8000-000000000121') THEN RAISE EXCEPTION 'Rejected request persisted'; END IF;
END $$;
SQL
echo 'Durable proposal registry rejects reserved infrastructure names atomically'
