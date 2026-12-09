-- Synthetic refund receipt only; no provider dispatch or production authority.
CREATE TABLE "PaymentRefundSettlement" (
 id TEXT PRIMARY KEY, "reviewId" TEXT NOT NULL UNIQUE REFERENCES "PaymentRefundReview"(id), "paymentIntentId" TEXT NOT NULL,
 provider TEXT NOT NULL CHECK(provider IN ('hubtel','paystack')), "providerRefundReference" TEXT NOT NULL CHECK("providerRefundReference" ~ '^[A-Za-z0-9_-]{8,150}$'),
 "payloadHash" TEXT NOT NULL CHECK("payloadHash" ~ '^[a-f0-9]{64}$'), "amountP" INTEGER NOT NULL CHECK("amountP">0), "postedBy" TEXT NOT NULL,
 "balanceBeforeP" INTEGER NOT NULL CHECK("balanceBeforeP">=0), "balanceAfterP" INTEGER NOT NULL CHECK("balanceAfterP">=0),
 "transactionRef" TEXT NOT NULL UNIQUE, "journalEntryNo" TEXT NOT NULL UNIQUE, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(provider,"providerRefundReference"), CHECK("balanceBeforeP"::bigint-"balanceAfterP"="amountP")
);
CREATE INDEX "PaymentRefundSettlement_paymentIntentId_idx" ON "PaymentRefundSettlement"("paymentIntentId");
CREATE FUNCTION protect_payment_refund_settlement() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r "PaymentRefundReview"%ROWTYPE; i "PaymentIntent"%ROWTYPE; s "PaymentSettlement"%ROWTYPE; j "JournalEntry"%ROWTYPE; w "Wallet"%ROWTYPE; reserved bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Refund settlement evidence retained' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO i FROM "PaymentIntent" WHERE id=NEW."paymentIntentId" FOR UPDATE;
 IF NOT FOUND OR i.mode<>'sandbox' OR i.status<>'success' OR i.provider<>NEW.provider OR i."providerReference" IS NULL OR i."providerReference"=NEW."providerRefundReference" OR i.direction<>'collection' OR i.purpose<>'wallet_deposit' OR i.currency<>'GHS' OR i."settledAt" IS NULL OR i."settledAt">NEW."createdAt" OR (i.provider='hubtel' AND (NEW."amountP"<>i."amountP" OR NEW."createdAt"-i."settledAt">interval '45 days')) THEN RAISE EXCEPTION 'Settled sandbox collection required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO r FROM "PaymentRefundReview" WHERE id=NEW."reviewId";
 IF NOT FOUND OR r."paymentIntentId"<>i.id OR r.status<>'reviewed' OR r."reviewedBy" IS DISTINCT FROM NEW."postedBy" OR r."preparedBy"=NEW."postedBy" OR r."amountP"<>NEW."amountP" OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."postedBy" AND role='accountant') THEN RAISE EXCEPTION 'Exact independently reviewed refund required' USING ERRCODE='check_violation'; END IF;
 SELECT coalesce(sum("amountP"),0) INTO reserved FROM "PaymentRefundSettlement" WHERE "paymentIntentId"=i.id;
 IF reserved+NEW."amountP">i."amountP" THEN RAISE EXCEPTION 'Refund exceeds original collection' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO s FROM "PaymentSettlement" WHERE "paymentIntentId"=i.id;
 IF NOT FOUND OR s."userId"<>i."userId" OR s."walletId" IS DISTINCT FROM i."walletId" OR s."amountP"<>i."amountP" OR EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||s."journalEntryNo") THEN RAISE EXCEPTION 'Original deposit evidence required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO w FROM "Wallet" WHERE id=s."walletId";
 IF NOT FOUND OR w."userId"<>i."userId" OR w.type<>'main' OR w.status<>'active' OR w.currency<>'GHS' OR w."balanceP"<>NEW."balanceAfterP" THEN RAISE EXCEPTION 'Exact owned wallet debit required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=NEW."journalEntryNo";
 IF NOT FOUND OR j.source IS DISTINCT FROM 'wallet_refund:'||r.id OR j."postedByUserId" IS DISTINCT FROM NEW."postedBy" OR NEW."transactionRef" IS DISTINCT FROM 'REFUND-'||r.id OR (SELECT count(*) FROM "JournalLine" WHERE "entryId"=j.id)<>2 OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=j.id AND account='2030 Member Wallet Liability' AND "debitP"=NEW."amountP" AND "creditP"=0) OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=j.id AND account='1020 Mobile money settlement float' AND "creditP"=NEW."amountP" AND "debitP"=0) OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=NEW."transactionRef" AND "userId"=i."userId" AND type='withdrawal' AND "amountP"=NEW."amountP" AND "balanceAfterP"=NEW."balanceAfterP" AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Exact refund posting required' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_refund_settlement_guard BEFORE INSERT OR UPDATE OR DELETE ON "PaymentRefundSettlement" FOR EACH ROW EXECUTE FUNCTION protect_payment_refund_settlement();
CREATE TRIGGER payment_refund_settlement_truncate BEFORE TRUNCATE ON "PaymentRefundSettlement" FOR EACH STATEMENT EXECUTE FUNCTION protect_payment_refund_settlement();
