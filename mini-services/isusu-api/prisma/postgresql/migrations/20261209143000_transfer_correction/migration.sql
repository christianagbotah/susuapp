CREATE TABLE "TransferCorrection" (
 id TEXT PRIMARY KEY, "originalReceiptId" TEXT NOT NULL REFERENCES "InternalTransferReceipt"(id), reference TEXT NOT NULL, "senderId" TEXT NOT NULL, "recipientId" TEXT NOT NULL, "requestId" TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>0),
 "amountP" INTEGER NOT NULL CHECK("amountP">=100), "sourceHash" TEXT NOT NULL CHECK("sourceHash" ~ '^[a-f0-9]{64}$'),
 "preparedBy" TEXT NOT NULL, "preparationNote" TEXT NOT NULL CHECK(length(btrim("preparationNote")) BETWEEN 10 AND 500),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','posted','rejected')), "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT,
 "reversalReceiptId" TEXT UNIQUE REFERENCES "InternalTransferReceipt"(id), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("originalReceiptId",revision), CHECK("senderId"<>"recipientId"),
 CHECK((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL AND "reversalReceiptId" IS NULL) OR
 (status IN ('posted','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewedAt">="createdAt" AND "reviewNote" IS NOT NULL AND length(btrim("reviewNote")) BETWEEN 10 AND 500 AND ((status='posted')=("reversalReceiptId" IS NOT NULL))))
);
CREATE UNIQUE INDEX transfer_correction_active_source ON "TransferCorrection"("originalReceiptId") WHERE status<>'rejected';
CREATE FUNCTION protect_transfer_correction() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE original "InternalTransferReceipt"%ROWTYPE; mirror "InternalTransferReceipt"%ROWTYPE; prior "TransferCorrection"%ROWTYPE; j "JournalEntry"%ROWTYPE; original_j "JournalEntry"%ROWTYPE;
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Transfer correction history retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'pending' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='admin') THEN RAISE EXCEPTION 'Administrator proposal required' USING ERRCODE='check_violation'; END IF;
 ELSE
 IF OLD.status<>'pending' OR NEW.status NOT IN ('posted','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','reversalReceiptId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','reversalReceiptId']) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent terminal decision required' USING ERRCODE='check_violation'; END IF;
 IF NEW.status='rejected' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO original FROM "InternalTransferReceipt" WHERE id=NEW."originalReceiptId" FOR UPDATE;
 IF NOT FOUND OR original.reference<>NEW.reference OR original."senderId"<>NEW."senderId" OR original."recipientId"<>NEW."recipientId" OR original."amountP"<>NEW."amountP" OR EXISTS(SELECT 1 FROM "TransferCorrection" WHERE "reversalReceiptId"=original.id) THEN RAISE EXCEPTION 'Exact original receipt required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO original_j FROM "JournalEntry" WHERE "entryNo"=original."journalEntryNo";
 IF NOT FOUND OR original_j.source IS DISTINCT FROM 'internal_wallet_transfer' OR original_j."postedByUserId" IS DISTINCT FROM original."senderId" OR EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||original."journalEntryNo") OR (SELECT count(*) FROM "JournalLine" WHERE "entryId"=original_j.id)<>2 OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=original_j.id AND account='2030 Member Wallet Liability' AND "debitP"=original."amountP" AND "creditP"=0) OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=original_j.id AND account='2030 Member Wallet Liability' AND "debitP"=0 AND "creditP"=original."amountP") OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=original.reference AND "userId"=original."senderId" AND "amountP"=original."amountP" AND "balanceAfterP"=original."senderAfterP" AND type='transfer' AND currency='GHS' AND status='completed') OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=original.reference||'-C' AND "userId"=original."recipientId" AND "amountP"=original."amountP" AND "balanceAfterP"=original."recipientAfterP" AND type='internal_transfer_received' AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Original paired transfer posting required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
 SELECT * INTO prior FROM "TransferCorrection" WHERE "originalReceiptId"=original.id ORDER BY revision DESC LIMIT 1;
 IF FOUND THEN IF prior.status<>'rejected' OR NEW.revision<>prior.revision+1 THEN RAISE EXCEPTION 'Invalid correction revision' USING ERRCODE='check_violation'; END IF;
 ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 ELSE
 SELECT * INTO mirror FROM "InternalTransferReceipt" WHERE id=NEW."reversalReceiptId";
 IF NOT FOUND OR mirror.id=original.id OR mirror."senderId"<>original."recipientId" OR mirror."recipientId"<>original."senderId" OR mirror."amountP"<>original."amountP" OR mirror."createdAt"<NEW."createdAt" THEN RAISE EXCEPTION 'Exact linked opposite movement required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=mirror."journalEntryNo";
 IF NOT FOUND OR j.source IS DISTINCT FROM 'internal_wallet_transfer' OR j."postedByUserId" IS DISTINCT FROM NEW."reviewedBy" OR EXISTS((SELECT account,"debitP","creditP" FROM "JournalLine" WHERE "entryId"=j.id EXCEPT ALL SELECT account,"creditP","debitP" FROM "JournalLine" WHERE "entryId"=original_j.id) UNION ALL (SELECT account,"creditP","debitP" FROM "JournalLine" WHERE "entryId"=original_j.id EXCEPT ALL SELECT account,"debitP","creditP" FROM "JournalLine" WHERE "entryId"=j.id)) OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=mirror.reference AND "userId"=mirror."senderId" AND "amountP"=mirror."amountP" AND "balanceAfterP"=mirror."senderAfterP" AND type='transfer' AND currency='GHS' AND status='completed') OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=mirror.reference||'-C' AND "userId"=mirror."recipientId" AND "amountP"=mirror."amountP" AND "balanceAfterP"=mirror."recipientAfterP" AND type='internal_transfer_received' AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Exact paired opposite posting required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER transfer_correction_guard BEFORE INSERT OR UPDATE OR DELETE ON "TransferCorrection" FOR EACH ROW EXECUTE FUNCTION protect_transfer_correction();
CREATE TRIGGER transfer_correction_no_truncate BEFORE TRUNCATE ON "TransferCorrection" FOR EACH STATEMENT EXECUTE FUNCTION protect_transfer_correction();

CREATE FUNCTION retain_transfer_correction_postings() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE affected text[]:=ARRAY[]::text[];
BEGIN
 IF TG_OP='TRUNCATE' THEN
  IF EXISTS(SELECT 1 FROM "TransferCorrection" WHERE status='posted') THEN RAISE EXCEPTION 'Linked transfer correction postings retained' USING ERRCODE='check_violation'; END IF;
  RETURN NULL;
 END IF;
 IF TG_TABLE_NAME='JournalEntry' THEN
  IF TG_OP<>'INSERT' THEN affected=array_append(affected,OLD."entryNo"); END IF;
  IF TG_OP<>'DELETE' THEN affected=array_append(affected,NEW."entryNo"); END IF;
  IF TG_OP<>'DELETE' AND NEW.source LIKE 'reversal:%' THEN affected=array_append(affected,substring(NEW.source from 10)); END IF;
 ELSIF TG_TABLE_NAME='JournalLine' THEN
  IF TG_OP<>'INSERT' THEN affected=affected||ARRAY(SELECT "entryNo" FROM "JournalEntry" WHERE id=OLD."entryId"); END IF;
  IF TG_OP<>'DELETE' THEN affected=affected||ARRAY(SELECT "entryNo" FROM "JournalEntry" WHERE id=NEW."entryId"); END IF;
 ELSE
  IF TG_OP<>'INSERT' THEN affected=array_append(affected,OLD.reference); END IF;
  IF TG_OP<>'DELETE' THEN affected=array_append(affected,NEW.reference); END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM "TransferCorrection" c JOIN "InternalTransferReceipt" r ON r.id=c."originalReceiptId" OR r.id=c."reversalReceiptId" WHERE c.status='posted' AND ((CASE WHEN TG_TABLE_NAME='Txn' THEN r.reference ELSE r."journalEntryNo" END)=ANY(affected) OR (TG_TABLE_NAME='Txn' AND (r.reference||'-C')=ANY(affected)))) THEN RAISE EXCEPTION 'Linked transfer correction postings retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER transfer_correction_protect_entry BEFORE INSERT OR UPDATE OR DELETE ON "JournalEntry" FOR EACH ROW EXECUTE FUNCTION retain_transfer_correction_postings();
CREATE TRIGGER transfer_correction_protect_line BEFORE INSERT OR UPDATE OR DELETE ON "JournalLine" FOR EACH ROW EXECUTE FUNCTION retain_transfer_correction_postings();
CREATE TRIGGER transfer_correction_protect_txn BEFORE UPDATE OR DELETE ON "Txn" FOR EACH ROW EXECUTE FUNCTION retain_transfer_correction_postings();
CREATE TRIGGER transfer_correction_protect_entry_truncate BEFORE TRUNCATE ON "JournalEntry" FOR EACH STATEMENT EXECUTE FUNCTION retain_transfer_correction_postings();
CREATE TRIGGER transfer_correction_protect_line_truncate BEFORE TRUNCATE ON "JournalLine" FOR EACH STATEMENT EXECUTE FUNCTION retain_transfer_correction_postings();
CREATE TRIGGER transfer_correction_protect_txn_truncate BEFORE TRUNCATE ON "Txn" FOR EACH STATEMENT EXECUTE FUNCTION retain_transfer_correction_postings();
