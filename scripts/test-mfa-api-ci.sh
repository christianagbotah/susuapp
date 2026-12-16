#!/usr/bin/env bash
# Hosted disposable PostgreSQL service; no production credentials or data.
set -euo pipefail
umask 077
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_OS:-} == Linux && ${RUNNER_TEMP:-} == /* && ${ISUSU_POSTGRES_CI_CONTAINER:-} =~ ^[a-f0-9]{12,64}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
psql_ci(){ local db=$1; shift; docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U isusu_ci -d "$db" "$@"; }
[[ $(psql_ci isusu_ci -c "SELECT current_user='isusu_ci' AND current_database()='isusu_ci' AND NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='isusupro_mfa_fixture') AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='isusupro_mfa_fixture_app')") == t ]]
psql_ci isusu_ci <<'SQL'
CREATE ROLE isusupro_mfa_fixture_app LOGIN PASSWORD 'ci-only-mfa-fixture' NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE DATABASE isusupro_mfa_fixture;
REVOKE ALL ON DATABASE isusupro_mfa_fixture FROM PUBLIC;
GRANT CONNECT ON DATABASE isusupro_mfa_fixture TO isusupro_mfa_fixture_app;
SQL
DATABASE_URL='postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusupro_mfa_fixture?schema=public' npx prisma migrate deploy --schema prisma/postgresql/schema.postgresql.ci.prisma
psql_ci isusupro_mfa_fixture <<'SQL'
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO isusupro_mfa_fixture_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO isusupro_mfa_fixture_app;
REVOKE ALL ON TABLE public._prisma_migrations FROM isusupro_mfa_fixture_app;
SQL
fixture=$(mktemp -d "$RUNNER_TEMP/isusu-mfa-fixture.XXXXXX")
DATABASE_URL='postgresql://isusupro_mfa_fixture_app:ci-only-mfa-fixture@127.0.0.1:5432/isusupro_mfa_fixture?schema=public' ISUSU_MFA_FIXTURE=github_hosted_disposable FIXTURE_TEMP="$fixture" node ../../scripts/test-mfa-api-rehearsal.cjs
echo 'PASS dedicated hosted MFA API acceptance'
