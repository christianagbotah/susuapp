-- Refund review records only; no external transfer, wallet debit or posting authority.
CREATE TABLE "PaymentRefundReview" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "paymentIntentId" TEXT NOT NULL REFERENCES "PaymentIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "requestId" TEXT NOT NULL UNIQUE,
 "amountP" INTEGER NOT NULL CHECK ("amountP">0),
 "reasonCode" TEXT NOT NULL CHECK ("reasonCode" IN ('duplicate_collection','incorrect_amount','customer_request','service_issue')),
 "preparedBy" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending','reviewed','rejected')),
 "reviewedBy" TEXT,
 "reviewedAt" TIMESTAMP(3),
 "decisionCode" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "PaymentRefundReview_decision_check" CHECK (
 ("status"='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "decisionCode" IS NULL)
 OR ("status"='reviewed' AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "decisionCode" IS NOT NULL AND "decisionCode"='evidence_reviewed')
 OR ("status"='rejected' AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "decisionCode" IS NOT NULL AND "decisionCode"='evidence_insufficient'))
);
CREATE INDEX "PaymentRefundReview_paymentIntentId_status_idx" ON "PaymentRefundReview"("paymentIntentId","status");
CREATE INDEX "PaymentRefundReview_createdAt_idx" ON "PaymentRefundReview"("createdAt");
CREATE FUNCTION validate_refund_review_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i "PaymentIntent"%ROWTYPE; reserved bigint;
BEGIN
 SELECT * INTO i FROM "PaymentIntent" WHERE id=NEW."paymentIntentId" FOR UPDATE;
 IF NOT FOUND OR i.status<>'success' OR i.purpose<>'wallet_deposit' OR i.direction<>'collection' OR i.currency<>'GHS' OR i."settledAt" IS NULL OR NOT EXISTS (SELECT 1 FROM "PaymentSettlement" s WHERE s."paymentIntentId"=i.id AND s."amountP"=i."amountP" AND s."userId"=i."userId" AND s."walletId"=i."walletId") THEN RAISE EXCEPTION 'Recorded settled collection required' USING ERRCODE='check_violation'; END IF;
 IF NEW.status<>'pending' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='admin') THEN RAISE EXCEPTION 'Administrator pending refund proposal required' USING ERRCODE='check_violation'; END IF;
 SELECT COALESCE(sum("amountP"),0) INTO reserved FROM "PaymentRefundReview" WHERE "paymentIntentId"=i.id AND status<>'rejected';
 IF NEW."amountP"::bigint+reserved>i."amountP" THEN RAISE EXCEPTION 'Refund review total exceeds original payment' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER refund_review_insert BEFORE INSERT ON "PaymentRefundReview" FOR EACH ROW EXECUTE FUNCTION validate_refund_review_insert();
CREATE FUNCTION protect_refund_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Refund review history retained' USING ERRCODE='check_violation'; END IF;
 IF OLD.status<>'pending' OR NEW.status NOT IN ('reviewed','rejected') OR NEW.id IS DISTINCT FROM OLD.id OR NEW."paymentIntentId" IS DISTINCT FROM OLD."paymentIntentId" OR NEW."requestId" IS DISTINCT FROM OLD."requestId" OR NEW."amountP" IS DISTINCT FROM OLD."amountP" OR NEW."reasonCode" IS DISTINCT FROM OLD."reasonCode" OR NEW."preparedBy" IS DISTINCT FROM OLD."preparedBy" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" OR NEW."reviewedBy"=OLD."preparedBy" OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent accountant decision required; immutable proposal' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER refund_review_update_delete BEFORE UPDATE OR DELETE ON "PaymentRefundReview" FOR EACH ROW EXECUTE FUNCTION protect_refund_review();
CREATE TRIGGER refund_review_truncate BEFORE TRUNCATE ON "PaymentRefundReview" FOR EACH STATEMENT EXECUTE FUNCTION protect_refund_review();
