-- Preserve existing audit history. Corrections require additional events, not edits.
CREATE FUNCTION retain_audit_history() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 RAISE EXCEPTION 'Recorded audit history is immutable' USING ERRCODE='check_violation';
END $$;
CREATE TRIGGER retain_audit_rows BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW EXECUTE FUNCTION retain_audit_history();
CREATE TRIGGER retain_audit_table BEFORE TRUNCATE ON "AuditLog"
FOR EACH STATEMENT EXECUTE FUNCTION retain_audit_history();
