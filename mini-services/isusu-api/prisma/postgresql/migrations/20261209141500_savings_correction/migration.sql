CREATE TABLE "SavingsCorrection" (
 id TEXT PRIMARY KEY, "originalReceiptId" TEXT NOT NULL REFERENCES "IndividualSavingsReceipt"(id), reference TEXT NOT NULL, "userId" TEXT NOT NULL, "requestId" TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>0),
 direction TEXT NOT NULL CHECK(direction IN ('save','release')), "amountP" INTEGER NOT NULL CHECK("amountP">0), "sourceHash" TEXT NOT NULL CHECK("sourceHash" ~ '^[a-f0-9]{64}$'),
 "preparedBy" TEXT NOT NULL, "preparationNote" TEXT NOT NULL CHECK(length(btrim("preparationNote")) BETWEEN 10 AND 500),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','posted','rejected')), "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT,
 "reversalReceiptId" TEXT UNIQUE REFERENCES "IndividualSavingsReceipt"(id), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("originalReceiptId",revision),
 CHECK((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL AND "reversalReceiptId" IS NULL) OR
 (status IN ('posted','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewedAt">="createdAt" AND "reviewNote" IS NOT NULL AND length(btrim("reviewNote")) BETWEEN 10 AND 500 AND ((status='posted')=("reversalReceiptId" IS NOT NULL))))
);
CREATE UNIQUE INDEX savings_correction_active_source ON "SavingsCorrection"("originalReceiptId") WHERE status<>'rejected';
CREATE FUNCTION protect_savings_correction() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE original "IndividualSavingsReceipt"%ROWTYPE; mirror "IndividualSavingsReceipt"%ROWTYPE; prior "SavingsCorrection"%ROWTYPE; j "JournalEntry"%ROWTYPE; original_j "JournalEntry"%ROWTYPE; src TEXT;
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Savings correction history retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'pending' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='admin') THEN RAISE EXCEPTION 'Administrator proposal required' USING ERRCODE='check_violation'; END IF;
 ELSE
 IF OLD.status<>'pending' OR NEW.status NOT IN ('posted','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','reversalReceiptId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','reversalReceiptId']) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent terminal decision required' USING ERRCODE='check_violation'; END IF;
 IF NEW.status='rejected' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO original FROM "IndividualSavingsReceipt" WHERE id=NEW."originalReceiptId" FOR UPDATE;
 IF NOT FOUND OR original.reference<>NEW.reference OR original."userId"<>NEW."userId" OR original."amountP"<>NEW."amountP" OR original.direction=NEW.direction OR EXISTS(SELECT 1 FROM "SavingsCorrection" WHERE "reversalReceiptId"=original.id) THEN RAISE EXCEPTION 'Exact original receipt required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO original_j FROM "JournalEntry" WHERE "entryNo"=original."journalEntryNo";
 IF NOT FOUND OR original_j.source IS DISTINCT FROM 'individual_savings_'||original.direction OR original_j."postedByUserId" IS DISTINCT FROM original."userId" OR EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||original."journalEntryNo") OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=original.reference AND "userId"=original."userId" AND "amountP"=original."amountP" AND "balanceAfterP"=original."mainAfterP" AND type=original_j.source AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Original recorded posting required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
 SELECT * INTO prior FROM "SavingsCorrection" WHERE "originalReceiptId"=original.id ORDER BY revision DESC LIMIT 1;
 IF FOUND THEN IF prior.status<>'rejected' OR NEW.revision<>prior.revision+1 THEN RAISE EXCEPTION 'Invalid correction revision' USING ERRCODE='check_violation'; END IF;
 ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 ELSE
 SELECT * INTO mirror FROM "IndividualSavingsReceipt" WHERE id=NEW."reversalReceiptId";
 IF NOT FOUND OR mirror.id=original.id OR mirror."userId"<>original."userId" OR mirror.direction<>NEW.direction OR mirror."amountP"<>original."amountP" OR mirror."createdAt"<NEW."createdAt" THEN RAISE EXCEPTION 'Exact linked opposite movement required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=mirror."journalEntryNo";
 src='individual_savings_'||mirror.direction;
 IF NOT FOUND OR j.source IS DISTINCT FROM src OR j."postedByUserId" IS DISTINCT FROM NEW."reviewedBy" OR EXISTS((SELECT account,"debitP","creditP" FROM "JournalLine" WHERE "entryId"=j.id EXCEPT ALL SELECT account,"creditP","debitP" FROM "JournalLine" WHERE "entryId"=original_j.id) UNION ALL (SELECT account,"creditP","debitP" FROM "JournalLine" WHERE "entryId"=original_j.id EXCEPT ALL SELECT account,"debitP","creditP" FROM "JournalLine" WHERE "entryId"=j.id)) OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=mirror.reference AND "userId"=mirror."userId" AND "amountP"=mirror."amountP" AND "balanceAfterP"=mirror."mainAfterP" AND type=src AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Exact mirror posting required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER savings_correction_guard BEFORE INSERT OR UPDATE OR DELETE ON "SavingsCorrection" FOR EACH ROW EXECUTE FUNCTION protect_savings_correction();
CREATE TRIGGER savings_correction_no_truncate BEFORE TRUNCATE ON "SavingsCorrection" FOR EACH STATEMENT EXECUTE FUNCTION protect_savings_correction();
