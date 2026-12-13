\set ON_ERROR_STOP on
-- Run only as the authorized PostgreSQL administrator connected to this pilot.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'isusupro_lightworld_pilot'
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='isusupro_lightworld_pilot_backup')
 THEN RAISE EXCEPTION 'Incorrect database, authority, or existing backup role'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relrowsecurity)
 THEN RAISE EXCEPTION 'Review row security before backup role provisioning'; END IF;
END $$;
CREATE ROLE isusupro_lightworld_pilot_backup NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
GRANT CONNECT ON DATABASE isusupro_lightworld_pilot TO isusupro_lightworld_pilot_backup;
GRANT USAGE ON SCHEMA public TO isusupro_lightworld_pilot_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO isusupro_lightworld_pilot_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO isusupro_lightworld_pilot_backup;
DO $$ BEGIN
 IF has_database_privilege('isusupro_lightworld_pilot_backup',current_database(),'CREATE,TEMP')
 OR has_schema_privilege('isusupro_lightworld_pilot_backup','public','CREATE')
 OR EXISTS(SELECT 1 FROM pg_database WHERE left(datname,9)='isusupro_' AND datname<>current_database() AND has_database_privilege('isusupro_lightworld_pilot_backup',oid,'CONNECT'))
 THEN RAISE EXCEPTION 'Backup role would inherit excessive permissions'; END IF;
END $$;
-- psql prompts privately for the new role password, never a command argument.
\password isusupro_lightworld_pilot_backup
ALTER ROLE isusupro_lightworld_pilot_backup LOGIN;
COMMIT;
