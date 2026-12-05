-- Existing review records are preserved. All new evidence starts as draft;
-- only independent final review metadata may change, and only once.
CREATE FUNCTION retain_accounting_review_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE doc jsonb; evidence_hash text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Accounting review evidence retained' USING ERRCODE='check_violation'; END IF;
 doc=to_jsonb(NEW); evidence_hash=COALESCE(doc->>'evidenceHash',doc->>'snapshotHash');
 IF evidence_hash IS NULL OR evidence_hash !~ '^[a-f0-9]{64}$' OR NEW."preparedBy" IS NULL OR length(btrim(NEW."preparedBy"))=0 OR NEW."preparationNote" IS NULL OR length(btrim(NEW."preparationNote"))<5 THEN RAISE EXCEPTION 'Invalid accounting evidence' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status IS DISTINCT FROM 'draft' OR NEW."reviewedBy" IS NOT NULL OR NEW."reviewedAt" IS NOT NULL OR NEW."reviewNote" IS NOT NULL THEN RAISE EXCEPTION 'Accounting evidence must begin as draft' USING ERRCODE='check_violation'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status IS DISTINCT FROM 'draft' OR NEW.status NOT IN ('reviewed','rejected') OR NEW."reviewedBy" IS NULL OR NEW."reviewedBy"=NEW."preparedBy" OR NEW."reviewedAt" IS NULL OR NEW."reviewNote" IS NULL OR length(btrim(NEW."reviewNote"))<5 OR (doc-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) THEN RAISE EXCEPTION 'Immutable independent accounting review evidence' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER retain_account_catalog_review BEFORE INSERT OR UPDATE OR DELETE ON "AccountCatalogReview" FOR EACH ROW EXECUTE FUNCTION retain_accounting_review_evidence();
CREATE TRIGGER retain_statement_comparison_review BEFORE INSERT OR UPDATE OR DELETE ON "StatementComparisonReview" FOR EACH ROW EXECUTE FUNCTION retain_accounting_review_evidence();
CREATE TRIGGER retain_opening_balance_review BEFORE INSERT OR UPDATE OR DELETE ON "OpeningBalanceReview" FOR EACH ROW EXECUTE FUNCTION retain_accounting_review_evidence();
