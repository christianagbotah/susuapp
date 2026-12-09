-- Source-linked manual correction history. Only non-control manual journals are eligible.
CREATE TABLE "ManualJournalCorrection" (
 id TEXT PRIMARY KEY, "entryNo" TEXT NOT NULL, "requestId" TEXT NOT NULL UNIQUE,
 revision INTEGER NOT NULL CHECK (revision>0), "snapshotJson" TEXT NOT NULL,
 "snapshotHash" TEXT NOT NULL CHECK ("snapshotHash" ~ '^[a-f0-9]{64}$'),
 "catalogReviewId" TEXT NOT NULL, "preparedBy" TEXT NOT NULL, "preparationNote" TEXT NOT NULL CHECK (length(btrim("preparationNote")) BETWEEN 5 AND 500),
 status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','rejected')),
 "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT, "postedEntryNo" TEXT UNIQUE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("entryNo",revision),
 CHECK ((status='draft' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL AND "postedEntryNo" IS NULL) OR
 (status IN ('posted','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt">="createdAt" AND "reviewedAt" IS NOT NULL AND "reviewNote" IS NOT NULL AND length(btrim("reviewNote")) BETWEEN 5 AND 500 AND ((status='posted')=("postedEntryNo" IS NOT NULL))))
);
CREATE UNIQUE INDEX manual_correction_active_source ON "ManualJournalCorrection"("entryNo") WHERE status<>'rejected';
CREATE FUNCTION protect_manual_correction() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE original "JournalEntry"%ROWTYPE; posted "JournalEntry"%ROWTYPE; prior "ManualJournalCorrection"%ROWTYPE;
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Manual correction history retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'draft' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='admin') THEN RAISE EXCEPTION 'Administrator draft required' USING ERRCODE='check_violation'; END IF;
 ELSE
  IF OLD.status<>'draft' OR NEW.status NOT IN ('posted','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','postedEntryNo']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','postedEntryNo']) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent terminal correction required' USING ERRCODE='check_violation'; END IF;
  IF NEW.status='rejected' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO original FROM "JournalEntry" WHERE "entryNo"=NEW."entryNo" FOR UPDATE;
 IF NOT FOUND OR original.source IS DISTINCT FROM 'manual' OR original."postedByUserId" IS NULL OR (SELECT count(*) FROM "JournalLine" WHERE "entryId"=original.id) NOT BETWEEN 2 AND 100 OR EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=original.id AND (account NOT IN ('1050 Fixed Assets — Equipment','3010 Retained Earnings') OR "debitP"<0 OR "creditP"<0 OR ("debitP">0)=("creditP">0))) OR (SELECT sum("debitP") FROM "JournalLine" WHERE "entryId"=original.id) IS DISTINCT FROM (SELECT sum("creditP") FROM "JournalLine" WHERE "entryId"=original.id) OR NOT EXISTS(SELECT 1 FROM "AccountCatalogReview" WHERE id=NEW."catalogReviewId" AND status='reviewed' AND "reviewedBy"<>"preparedBy") OR encode(sha256(convert_to(NEW."snapshotJson",'UTF8')),'hex')<>NEW."snapshotHash" THEN RAISE EXCEPTION 'Eligible source and current review evidence required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||NEW."entryNo") THEN RAISE EXCEPTION 'Already reversed' USING ERRCODE='check_violation'; END IF;
  SELECT * INTO prior FROM "ManualJournalCorrection" WHERE "entryNo"=NEW."entryNo" ORDER BY revision DESC LIMIT 1;
  IF FOUND THEN IF prior.status<>'rejected' OR NEW.revision<>prior.revision+1 THEN RAISE EXCEPTION 'Invalid correction revision' USING ERRCODE='check_violation'; END IF;
  ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 ELSE
  SELECT * INTO posted FROM "JournalEntry" WHERE "entryNo"=NEW."postedEntryNo";
  IF NOT FOUND OR posted.source IS DISTINCT FROM 'reversal:'||original."entryNo" OR posted."postedByUserId" IS DISTINCT FROM NEW."reviewedBy" OR posted."entryNo" IS DISTINCT FROM 'JV-R-'||original."entryNo" OR posted.date<original.date OR EXISTS((SELECT account,"debitP","creditP",memo FROM "JournalLine" WHERE "entryId"=posted.id EXCEPT ALL SELECT account,"creditP","debitP",memo FROM "JournalLine" WHERE "entryId"=original.id) UNION ALL (SELECT account,"creditP","debitP",memo FROM "JournalLine" WHERE "entryId"=original.id EXCEPT ALL SELECT account,"debitP","creditP",memo FROM "JournalLine" WHERE "entryId"=posted.id)) THEN RAISE EXCEPTION 'Exact linked reversal required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER manual_correction_guard BEFORE INSERT OR UPDATE OR DELETE ON "ManualJournalCorrection" FOR EACH ROW EXECUTE FUNCTION protect_manual_correction();
CREATE TRIGGER manual_correction_no_truncate BEFORE TRUNCATE ON "ManualJournalCorrection" FOR EACH STATEMENT EXECUTE FUNCTION protect_manual_correction();
