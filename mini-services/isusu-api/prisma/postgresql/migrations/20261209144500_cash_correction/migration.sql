CREATE TABLE "CashCorrection" (
 id TEXT PRIMARY KEY, "collectionId" TEXT NOT NULL REFERENCES "CashCollection"(id), reference TEXT NOT NULL, branch TEXT NOT NULL, "customerId" TEXT NOT NULL, "amountP" INTEGER NOT NULL CHECK("amountP">0),
 "sourceHash" TEXT NOT NULL CHECK("sourceHash" ~ '^[a-f0-9]{64}$'), "requestId" TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>0),
 "preparedBy" TEXT NOT NULL, "preparationNote" TEXT NOT NULL CHECK(length(btrim("preparationNote")) BETWEEN 10 AND 500),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','posted','rejected')), "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT,
 "journalEntryNo" TEXT UNIQUE, "transactionRef" TEXT UNIQUE, "balanceBeforeP" INTEGER, "balanceAfterP" INTEGER, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("collectionId",revision),
 CHECK((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR (status IN ('posted','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewedAt">="createdAt" AND "reviewNote" IS NOT NULL AND length(btrim("reviewNote")) BETWEEN 10 AND 500)),
 CHECK((status='posted' AND "journalEntryNo" IS NOT NULL AND "transactionRef" IS NOT NULL AND "balanceBeforeP" IS NOT NULL AND "balanceAfterP" IS NOT NULL AND "balanceAfterP">=0 AND "balanceBeforeP"::bigint-"balanceAfterP"="amountP") OR (status<>'posted' AND "journalEntryNo" IS NULL AND "transactionRef" IS NULL AND "balanceBeforeP" IS NULL AND "balanceAfterP" IS NULL))
);
CREATE UNIQUE INDEX cash_correction_one_active ON "CashCorrection"("collectionId") WHERE status<>'rejected';
CREATE INDEX "CashCorrection_branch_status_reviewedAt_idx" ON "CashCorrection"(branch,status,"reviewedAt");
CREATE FUNCTION protect_cash_correction() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE c "CashCollection"%ROWTYPE; j "JournalEntry"%ROWTYPE; original_j "JournalEntry"%ROWTYPE; prior "CashCorrection"%ROWTYPE;
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Cash correction history retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'pending' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='branch_manager' AND branch=NEW.branch) THEN RAISE EXCEPTION 'Assigned independent manager required' USING ERRCODE='check_violation'; END IF;
 ELSE
  IF OLD.status<>'pending' OR NEW.status NOT IN ('posted','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','journalEntryNo','transactionRef','balanceBeforeP','balanceAfterP']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','journalEntryNo','transactionRef','balanceBeforeP','balanceAfterP']) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent terminal decision required' USING ERRCODE='check_violation'; END IF;
  IF NEW.status='rejected' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO c FROM "CashCollection" WHERE id=NEW."collectionId" FOR UPDATE;
 IF NOT FOUND OR c.state<>'accepted' OR c.reference<>NEW.reference OR c.branch<>NEW.branch OR c."customerId"<>NEW."customerId" OR c."amountP"<>NEW."amountP" OR c."countedP" IS DISTINCT FROM c."amountP" OR c."reviewedBy" IS NULL OR NEW."preparedBy" IN (c."agentId",c."reviewedBy") OR NEW."reviewedBy" IN (c."agentId",c."reviewedBy") THEN RAISE EXCEPTION 'Exact independently counted source required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO original_j FROM "JournalEntry" WHERE "entryNo"=c."journalEntryNo";
 IF NOT FOUND OR original_j.source IS DISTINCT FROM 'cash_collection_accepted' OR original_j."postedByUserId" IS DISTINCT FROM c."reviewedBy" OR (SELECT count(*) FROM "JournalLine" WHERE "entryId"=original_j.id)<>2 OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=original_j.id AND account='1010 Cash on Hand — Teller Chest' AND "debitP"=c."amountP" AND "creditP"=0 AND memo=c.reference) OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=original_j.id AND account='2030 Member Wallet Liability' AND "creditP"=c."amountP" AND "debitP"=0 AND memo=c.reference) OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=c.reference AND "userId"=c."customerId" AND type='deposit' AND "amountP"=c."amountP" AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Original cash posting required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||original_j."entryNo") THEN RAISE EXCEPTION 'Already reversed' USING ERRCODE='check_violation'; END IF;
  SELECT * INTO prior FROM "CashCorrection" WHERE "collectionId"=c.id ORDER BY revision DESC LIMIT 1;
  IF FOUND THEN IF prior.status<>'rejected' OR NEW.revision<>prior.revision+1 THEN RAISE EXCEPTION 'Invalid revision' USING ERRCODE='check_violation'; END IF;
  ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 ELSE
  SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=NEW."journalEntryNo";
  IF NOT FOUND OR j.source IS DISTINCT FROM 'reversal:'||original_j."entryNo" OR j."entryNo" IS DISTINCT FROM 'JV-R-'||original_j."entryNo" OR j."postedByUserId" IS DISTINCT FROM NEW."reviewedBy" OR j.date<original_j.date OR NEW."transactionRef" IS DISTINCT FROM 'COR-'||c.reference OR EXISTS((SELECT account,"debitP","creditP",memo FROM "JournalLine" WHERE "entryId"=j.id EXCEPT ALL SELECT account,"creditP","debitP",memo FROM "JournalLine" WHERE "entryId"=original_j.id) UNION ALL (SELECT account,"creditP","debitP",memo FROM "JournalLine" WHERE "entryId"=original_j.id EXCEPT ALL SELECT account,"debitP","creditP",memo FROM "JournalLine" WHERE "entryId"=j.id)) OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=NEW."transactionRef" AND "userId"=c."customerId" AND type='withdrawal' AND "amountP"=c."amountP" AND "balanceAfterP"=NEW."balanceAfterP" AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Exact linked correction required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cash_correction_guard BEFORE INSERT OR UPDATE OR DELETE ON "CashCorrection" FOR EACH ROW EXECUTE FUNCTION protect_cash_correction();
CREATE TRIGGER cash_correction_no_truncate BEFORE TRUNCATE ON "CashCorrection" FOR EACH STATEMENT EXECUTE FUNCTION protect_cash_correction();
