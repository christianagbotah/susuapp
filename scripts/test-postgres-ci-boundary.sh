#!/usr/bin/env bash
# Disposable GitHub PostgreSQL service only. No shared server or production credentials.
set -euo pipefail
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${ISUSU_POSTGRES_CI_CONTAINER:-} =~ ^[a-f0-9]{12,64}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
psql_ci(){ docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusu_ci "$@"; }
psql_ci <<'SQL'
CREATE ROLE isusupro_qa_one_app LOGIN PASSWORD 'ci-boundary-fixture-one' NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE isusupro_qa_two_app LOGIN PASSWORD 'ci-boundary-fixture-two' NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE DATABASE isusupro_qa_one;
CREATE DATABASE isusupro_qa_two;
REVOKE CONNECT ON DATABASE isusupro_qa_one FROM PUBLIC;
REVOKE CONNECT ON DATABASE isusupro_qa_two FROM PUBLIC;
GRANT CONNECT ON DATABASE isusupro_qa_one TO isusupro_qa_one_app;
GRANT CONNECT ON DATABASE isusupro_qa_two TO isusupro_qa_two_app;
SQL
# Use the administrative CI identity for migrations, not the runtime login.
DATABASE_URL='postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusupro_qa_one?schema=public' npx prisma migrate deploy --schema prisma/postgresql/schema.postgresql.ci.prisma
docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusupro_qa_one <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO isusupro_qa_one_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO isusupro_qa_one_app;
REVOKE ALL ON TABLE public._prisma_migrations FROM isusupro_qa_one_app;
SQL
runtime_sql(){ docker exec -e PGPASSWORD=ci-boundary-fixture-one "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U isusupro_qa_one_app -d isusupro_qa_one -c "$1"; }
runtime_sql 'SELECT count(*) FROM public."SusuGroup"' >/dev/null
runtime_sql "BEGIN; INSERT INTO public.\"SusuGroup\" (id,name,description,\"contributionFrequency\",\"contributionAmountP\",\"memberCount\",\"currentRound\",\"totalRounds\") VALUES ('qa-grant-check','Synthetic','CI','daily',100,2,1,2); ROLLBACK" >/dev/null
if runtime_sql 'CREATE TABLE public.qa_unexpected_ddl (id int)' >/dev/null 2>&1; then echo 'Runtime role unexpectedly has DDL privilege'; exit 1; fi
if runtime_sql 'SELECT count(*) FROM public._prisma_migrations' >/dev/null 2>&1; then echo 'Runtime role unexpectedly reads migration metadata'; exit 1; fi
base='postgresql://isusupro_qa_one_app:ci-boundary-fixture-one@127.0.0.1:5432/isusupro_qa_one?schema=public'
log=$(mktemp "$RUNNER_TEMP/isusu-boundary.XXXXXX")
pid=''
second_pid=''
cleanup(){ if [[ -n $second_pid ]]; then kill "$second_pid" 2>/dev/null || true; wait "$second_pid" 2>/dev/null || true; fi; if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; }
trap cleanup EXIT
launch(){ NODE_ENV=production ISUSU_DEPLOYMENT_CLASS=synthetic_preview ISUSU_INSTANCE_CODE=qa_one API_BIND_HOST=127.0.0.1 PORT=4400 DATABASE_URL="$base" node dist/main.js >"$log" 2>&1 & pid=$!; }
launch
for i in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:4400/api/v1/health >/dev/null 2>&1; then break; fi
  kill -0 "$pid" 2>/dev/null || { echo 'Dedicated least-privilege instance failed to start'; exit 1; }
  sleep 1
done
curl -fsS http://127.0.0.1:4400/api/v1/health >/dev/null
cleanup; pid=''
# The role cannot connect to the other instance even when the password is valid.
if docker exec -e PGPASSWORD=ci-boundary-fixture-one "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -h 127.0.0.1 -U isusupro_qa_one_app -d isusupro_qa_two -c 'SELECT 1' >/dev/null 2>&1; then echo 'Cross-institution connection unexpectedly succeeded'; exit 1; fi
# Deliberate synthetic misconfiguration must fail before the HTTP listener starts.
psql_ci -c 'GRANT CONNECT ON DATABASE isusupro_qa_two TO isusupro_qa_one_app'
launch
for i in $(seq 1 15); do if ! kill -0 "$pid" 2>/dev/null; then break; fi; sleep 1; done
if kill -0 "$pid" 2>/dev/null; then echo 'Cross-institution grant did not fail closed'; exit 1; fi
if wait "$pid"; then echo 'Expected startup rejection'; exit 1; fi
pid=''
grep -Fq 'Institution database boundary not verified' "$log"
if curl -fsS http://127.0.0.1:4400/api/v1/health >/dev/null 2>&1; then echo 'Rejected instance still listening'; exit 1; fi
psql_ci -c 'REVOKE CONNECT ON DATABASE isusupro_qa_two FROM isusupro_qa_one_app'
# Check startup refusal if schema privileges drift after provisioning.
docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusupro_qa_one -c 'REVOKE UPDATE ON TABLE public."Wallet" FROM isusupro_qa_one_app'
launch
for i in $(seq 1 15); do if ! kill -0 "$pid" 2>/dev/null; then break; fi; sleep 1; done
if kill -0 "$pid" 2>/dev/null; then echo 'Missing domain table privilege did not fail closed'; exit 1; fi
if wait "$pid"; then echo 'Expected schema startup rejection'; exit 1; fi
pid=''
grep -Fq 'Institution database boundary not verified' "$log"
if curl -fsS http://127.0.0.1:4400/api/v1/health >/dev/null 2>&1; then echo 'Rejected instance still listening'; exit 1; fi
docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusupro_qa_one -c 'GRANT UPDATE ON TABLE public."Wallet" TO isusupro_qa_one_app'
echo 'PostgreSQL migrated schema, dedicated role, cross-instance connection denial and startup rejection on privilege drift verified'

# Two fully migrated disposable tenants with deliberately identical local user
# identities, but different wallet balances. The shared CI signing key is
# intentional: persisted session binding must independently reject foreign JWTs.
DATABASE_URL='postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusupro_qa_two?schema=public' npx prisma migrate deploy --schema prisma/postgresql/schema.postgresql.ci.prisma
docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusupro_qa_two <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO isusupro_qa_two_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO isusupro_qa_two_app;
REVOKE ALL ON TABLE public._prisma_migrations FROM isusupro_qa_two_app;
SQL
fixture_hash=$(node -e "process.stdout.write(require('bcryptjs').hashSync('739251',10))")
for tenant in one two; do
  if [[ $tenant == one ]]; then balance=1234; display='Synthetic Tenant One'; else balance=9876; display='Synthetic Tenant Two'; fi
  docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d "isusupro_qa_$tenant" -v "fixture_hash=$fixture_hash" -v "display=$display" -v "balance=$balance" <<'SQL'
INSERT INTO public."User"(id,name,email,phone,role,"memberSince","passwordHash") VALUES ('qa-identical-user',:'display','qa@example.invalid','0240000001','customer','2026-01-01',:'fixture_hash');
INSERT INTO public."Wallet"(id,"userId",type,"balanceP","isDefault") VALUES ('qa-identical-wallet','qa-identical-user','main',:balance,true);
SQL
done
unset fixture_hash
launch
second_log=$(mktemp "$RUNNER_TEMP/isusu-boundary-two.XXXXXX")
NODE_ENV=production ISUSU_DEPLOYMENT_CLASS=synthetic_preview ISUSU_INSTANCE_CODE=qa_two API_BIND_HOST=127.0.0.1 PORT=4401 DATABASE_URL='postgresql://isusupro_qa_two_app:ci-boundary-fixture-two@127.0.0.1:5432/isusupro_qa_two?schema=public' node dist/main.js >"$second_log" 2>&1 & second_pid=$!
for i in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:4400/api/v1/health >/dev/null 2>&1 && curl -fsS http://127.0.0.1:4401/api/v1/health >/dev/null 2>&1; then break; fi
  kill -0 "$pid" && kill -0 "$second_pid" || { echo 'Two-tenant startup failed'; exit 1; }
  sleep 1
done
node ../../scripts/test-tenant-session-isolation.cjs
echo 'Two-tenant API session and wallet isolation verified'
