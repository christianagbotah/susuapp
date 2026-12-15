"""Compare an isolated synthetic PostgreSQL fixture with its restored copy.

Runs only inside CI against the explicitly provided service container. Prints
counts and match results, not row values, credentials, or personal identifiers.
"""
import hashlib
import json
import os
import re
import subprocess
import sys


def fingerprint(query_output: str) -> str:
    return hashlib.sha256(query_output.encode('utf-8')).hexdigest()


def main() -> None:
    container = os.environ.get('ISUSU_POSTGRES_CI_CONTAINER', '')
    if os.environ.get('CI') != 'true' or not re.fullmatch(r'[0-9a-f]{12,64}', container):
        raise SystemExit('Requires an isolated CI PostgreSQL container')

    if sys.argv[1:] == ['--pilot-backup'] and os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted':
        source, restored = 'isusupro_lightworld_pilot', 'isusu_ci_pilot_backup_restore'
    elif not sys.argv[1:]:
        source, restored = 'isusu_ci', 'isusu_ci_restore'
    else:
        raise SystemExit('Unexpected fixture selection')

    def query(database: str, sql: str) -> str:
        if database not in (source, restored):
            raise ValueError('Unexpected fixture database')
        return subprocess.check_output([
            'docker', 'exec', container, 'psql', '-X', '-qAt', '-v',
            'ON_ERROR_STOP=1', '-U', 'isusu_ci', '-d', database, '-c', sql,
        ], text=True).strip()

    tables_sql = "SELECT coalesce(json_agg(tablename ORDER BY tablename), '[]'::json) FROM pg_tables WHERE schemaname='public'"
    tables = json.loads(query(source, tables_sql))
    if not tables or tables != json.loads(query(restored, tables_sql)):
        raise SystemExit('Restored table list mismatch')
    metadata_queries = [
        "SELECT coalesce(json_agg(x ORDER BY table_name, ordinal_position),'[]'::json) FROM (SELECT table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public') x",
        "SELECT coalesce(json_agg(x ORDER BY rel,conname),'[]'::json) FROM (SELECT c.relname AS rel, k.conname, k.contype, pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public') x",
        "SELECT coalesce(json_agg(x ORDER BY tablename,indexname),'[]'::json) FROM (SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public') x",
        # Security-critical SQL behavior must survive recovery as well as rows.
        "SELECT coalesce(json_agg(x ORDER BY name,args),'[]'::json) FROM (SELECT p.proname AS name,pg_get_function_identity_arguments(p.oid) AS args,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p','w')) x",
        "SELECT coalesce(json_agg(x ORDER BY rel,name),'[]'::json) FROM (SELECT c.relname AS rel,t.tgname AS name,t.tgenabled AS enabled,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal) x",
    ]
    for i, sql in enumerate(metadata_queries, 1):
        if fingerprint(query(source, sql)) != fingerprint(query(restored, sql)):
            raise SystemExit(f'Restored schema fingerprint {i} mismatch')
    total = 0
    for table in tables:
        if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', table):
            raise SystemExit('Unexpected fixture table name')
        # JSONB text gives a stable object representation; order by that text
        # so physical row order in the restored database is immaterial.
        sql = f'SELECT to_jsonb(t)::text FROM public."{table}" t ORDER BY to_jsonb(t)::text COLLATE "C"'
        if fingerprint(query(source, sql)) != fingerprint(query(restored, sql)):
            raise SystemExit(f'Restored rows differ in table {table}')
        total += int(query(source, f'SELECT count(*) FROM public."{table}"'))
    print(f'PostgreSQL restore verified: {len(tables)} tables, {total} rows, matching column, constraint, index, function and trigger definitions')


if __name__ == '__main__':
    main()
