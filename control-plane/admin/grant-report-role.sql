-- Apply only by an authorized DBA to the dedicated control-plane database.
-- The role must already exist with a separately provisioned password. No password in this file.
DO $$ BEGIN
 IF current_database()<>'isusu_control_plane' THEN RAISE EXCEPTION 'Dedicated control-plane database required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='isusu_control_reporter' AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN RAISE EXCEPTION 'Restricted reporting role required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname='isusu_control_reporter') THEN RAISE EXCEPTION 'Reporting role must not inherit other roles'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname='isusu_control_reporter') THEN RAISE EXCEPTION 'Reporting role must not own relations'; END IF;
END $$;
BEGIN;
GRANT CONNECT ON DATABASE isusu_control_plane TO isusu_control_reporter;
GRANT USAGE ON SCHEMA public TO isusu_control_reporter;
GRANT SELECT ON public.workspace_rehearsal_overview TO isusu_control_reporter;
DO $$ BEGIN
 IF has_database_privilege('isusu_control_reporter',current_database(),'CREATE') OR has_schema_privilege('isusu_control_reporter','public','CREATE') THEN RAISE EXCEPTION 'Reporting role has creation privileges'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') AND (has_table_privilege('isusu_control_reporter',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR (c.relname<>'workspace_rehearsal_overview' AND has_table_privilege('isusu_control_reporter',c.oid,'SELECT')))) THEN RAISE EXCEPTION 'Unexpected reporting role table privileges'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('record_workspace_proposal','record_dns_intent','record_workspace_allocation','claim_workspace_rehearsal_step','finish_workspace_rehearsal_step','record_subscription_month_quote') AND has_function_privilege('isusu_control_reporter',p.oid,'EXECUTE')) THEN RAISE EXCEPTION 'Unexpected reporting role mutation authority'; END IF;
END $$;
COMMIT;
