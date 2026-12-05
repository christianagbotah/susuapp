CREATE TABLE "AccountingPeriodClose" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "cutoff" TIMESTAMP(3) NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "entryCount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "preparedBy" TEXT NOT NULL,
    "preparationNote" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountingPeriodClose_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AccountingPeriodClose_status_check" CHECK ("status" IN ('draft','closed','rejected') AND "entryCount">=0 AND "revision">0 AND "snapshotHash" ~ '^[a-f0-9]{64}$' AND "period" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' AND (("status"='draft' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR ("status"<>'draft' AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewNote" IS NOT NULL)))
);
CREATE UNIQUE INDEX "AccountingPeriodClose_period_revision_key" ON "AccountingPeriodClose"("period", "revision");
CREATE INDEX "AccountingPeriodClose_status_cutoff_idx" ON "AccountingPeriodClose"("status", "cutoff");
-- Use the current transaction's read of a permanent closed cutoff. Normal writers
-- acquire relation write locks; approval takes both journal table locks before its snapshot.
CREATE FUNCTION reject_closed_journal_entry() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE closed_through timestamp;
BEGIN
 SELECT max("cutoff") INTO closed_through FROM public."AccountingPeriodClose" WHERE status='closed';
 IF closed_through IS NOT NULL THEN
  IF TG_OP IN ('UPDATE','DELETE') THEN IF OLD.date<closed_through THEN RAISE EXCEPTION 'Closed journal cutoff' USING ERRCODE='check_violation'; END IF; END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN IF NEW.date<closed_through THEN RAISE EXCEPTION 'Closed journal cutoff' USING ERRCODE='check_violation'; END IF; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER reject_closed_journal_entry BEFORE INSERT OR UPDATE OR DELETE ON "JournalEntry" FOR EACH ROW EXECUTE FUNCTION reject_closed_journal_entry();
CREATE FUNCTION reject_closed_journal_line() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE closed_through timestamp;
BEGIN
 SELECT max("cutoff") INTO closed_through FROM public."AccountingPeriodClose" WHERE status='closed';
 IF closed_through IS NOT NULL THEN
  IF TG_OP IN ('UPDATE','DELETE') THEN IF EXISTS(SELECT 1 FROM public."JournalEntry" WHERE id=OLD."entryId" AND date<closed_through) THEN RAISE EXCEPTION 'Closed journal cutoff' USING ERRCODE='check_violation'; END IF; END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN IF EXISTS(SELECT 1 FROM public."JournalEntry" WHERE id=NEW."entryId" AND date<closed_through) THEN RAISE EXCEPTION 'Closed journal cutoff' USING ERRCODE='check_violation'; END IF; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER reject_closed_journal_line BEFORE INSERT OR UPDATE OR DELETE ON "JournalLine" FOR EACH ROW EXECUTE FUNCTION reject_closed_journal_line();
CREATE FUNCTION immutable_period_close() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'draft' OR NEW.cutoff IS DISTINCT FROM (to_date(NEW.period||'-01','YYYY-MM-DD')+interval '1 month') OR NEW.cutoff>(clock_timestamp() AT TIME ZONE 'UTC') THEN RAISE EXCEPTION 'Invalid cutoff draft' USING ERRCODE='check_violation'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Period review evidence retained' USING ERRCODE='check_violation'; END IF;
 IF OLD.status<>'draft' OR NEW.status NOT IN ('closed','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) THEN RAISE EXCEPTION 'Immutable period review evidence' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER immutable_period_close BEFORE INSERT OR UPDATE OR DELETE ON "AccountingPeriodClose" FOR EACH ROW EXECUTE FUNCTION immutable_period_close();
