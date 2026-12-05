-- Durable provider intents, callback evidence and wallet settlement links.
-- No raw provider payload or full payment credential is persisted.


CREATE TABLE "PaymentIntent" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "clientReference" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "walletId" TEXT,
    "loanId" TEXT,
    "requestedByUserId" TEXT,
    "amountP" INTEGER NOT NULL,
    "feeP" INTEGER NOT NULL DEFAULT 0,
    "totalP" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GHS',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "network" TEXT,
    "phoneLast4" TEXT,
    "providerReference" TEXT,
    "providerMessage" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "lastProviderCheckAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentIntent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentProviderEvent" (
    "id" TEXT NOT NULL,
    "paymentIntentId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "clientReference" TEXT NOT NULL,
    "providerReference" TEXT,
    "providerStatus" TEXT,
    "providerAmountP" INTEGER,
    "providerCurrency" TEXT,
    "payloadHash" TEXT NOT NULL,
    "signatureStatus" TEXT NOT NULL DEFAULT 'not_supported',
    "statusCheckStatus" TEXT NOT NULL DEFAULT 'pending',
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "failureCode" TEXT,
    "failureMessage" TEXT,

    CONSTRAINT "PaymentProviderEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentSettlement" (
    "id" TEXT NOT NULL,
    "paymentIntentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "feeP" INTEGER NOT NULL DEFAULT 0,
    "totalP" INTEGER NOT NULL,
    "txnReference" TEXT NOT NULL,
    "journalEntryNo" TEXT NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentSettlement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PaymentIntent_reference_key" ON "PaymentIntent"("reference");
CREATE UNIQUE INDEX "PaymentIntent_clientReference_key" ON "PaymentIntent"("clientReference");
CREATE INDEX "PaymentIntent_userId_createdAt_idx" ON "PaymentIntent"("userId", "createdAt");
CREATE INDEX "PaymentIntent_status_createdAt_idx" ON "PaymentIntent"("status", "createdAt");
CREATE INDEX "PaymentIntent_walletId_idx" ON "PaymentIntent"("walletId");
CREATE INDEX "PaymentIntent_loanId_idx" ON "PaymentIntent"("loanId");
CREATE UNIQUE INDEX "PaymentIntent_userId_idempotencyKey_key" ON "PaymentIntent"("userId", "idempotencyKey");
CREATE UNIQUE INDEX "PaymentIntent_provider_providerReference_key" ON "PaymentIntent"("provider", "providerReference");
CREATE UNIQUE INDEX "PaymentProviderEvent_dedupeKey_key" ON "PaymentProviderEvent"("dedupeKey");
CREATE INDEX "PaymentProviderEvent_paymentIntentId_receivedAt_idx" ON "PaymentProviderEvent"("paymentIntentId", "receivedAt");
CREATE INDEX "PaymentProviderEvent_provider_clientReference_idx" ON "PaymentProviderEvent"("provider", "clientReference");
CREATE UNIQUE INDEX "PaymentSettlement_paymentIntentId_key" ON "PaymentSettlement"("paymentIntentId");
CREATE UNIQUE INDEX "PaymentSettlement_txnReference_key" ON "PaymentSettlement"("txnReference");
CREATE UNIQUE INDEX "PaymentSettlement_journalEntryNo_key" ON "PaymentSettlement"("journalEntryNo");
CREATE INDEX "PaymentSettlement_userId_settledAt_idx" ON "PaymentSettlement"("userId", "settledAt");
CREATE INDEX "PaymentSettlement_walletId_settledAt_idx" ON "PaymentSettlement"("walletId", "settledAt");

ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentProviderEvent" ADD CONSTRAINT "PaymentProviderEvent_paymentIntentId_fkey" FOREIGN KEY ("paymentIntentId") REFERENCES "PaymentIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentSettlement" ADD CONSTRAINT "PaymentSettlement_paymentIntentId_fkey" FOREIGN KEY ("paymentIntentId") REFERENCES "PaymentIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentSettlement" ADD CONSTRAINT "PaymentSettlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentSettlement" ADD CONSTRAINT "PaymentSettlement_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentSettlement" ADD CONSTRAINT "PaymentSettlement_txnReference_fkey" FOREIGN KEY ("txnReference") REFERENCES "Txn"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentSettlement" ADD CONSTRAINT "PaymentSettlement_journalEntryNo_fkey" FOREIGN KEY ("journalEntryNo") REFERENCES "JournalEntry"("entryNo") ON DELETE RESTRICT ON UPDATE CASCADE;



ALTER TABLE "PaymentIntent"
  ADD CONSTRAINT "PaymentIntent_provider_check" CHECK ("provider" IN ('hubtel','paystack')),
  ADD CONSTRAINT "PaymentIntent_mode_check" CHECK ("mode" IN ('sandbox','live')),
  ADD CONSTRAINT "PaymentIntent_direction_check" CHECK ("direction" IN ('collection','disbursement')),
  ADD CONSTRAINT "PaymentIntent_purpose_check" CHECK ("purpose" IN ('wallet_deposit','loan_repayment','susu_contribution','loan_disbursement','susu_payout')),
  ADD CONSTRAINT "PaymentIntent_status_check" CHECK ("status" IN ('pending','processing','success','failed','cancelled','expired','review')),
  ADD CONSTRAINT "PaymentIntent_amount_check" CHECK ("amountP">0 AND "feeP"=0 AND "totalP"="amountP"+"feeP"),
  ADD CONSTRAINT "PaymentIntent_currency_check" CHECK ("currency"='GHS'),
  ADD CONSTRAINT "PaymentIntent_reference_check" CHECK ("reference" ~ '^[A-Z0-9-]{8,48}$' AND "clientReference" ~ '^[A-Za-z0-9]{1,36}$'),
  ADD CONSTRAINT "PaymentIntent_idempotency_check" CHECK (length("idempotencyKey") BETWEEN 16 AND 128),
  ADD CONSTRAINT "PaymentIntent_request_hash_check" CHECK ("requestHash" ~ '^[a-f0-9]{64}$'),
  ADD CONSTRAINT "PaymentIntent_phone_last4_check" CHECK ("phoneLast4" IS NULL OR "phoneLast4" ~ '^[0-9]{4}$'),
  ADD CONSTRAINT "PaymentIntent_wallet_deposit_check" CHECK ("purpose"<>'wallet_deposit' OR ("direction"='collection' AND "walletId" IS NOT NULL));

ALTER TABLE "PaymentProviderEvent"
  ADD CONSTRAINT "PaymentProviderEvent_provider_check" CHECK ("provider" IN ('hubtel','paystack')),
  ADD CONSTRAINT "PaymentProviderEvent_hash_check" CHECK ("payloadHash" ~ '^[a-f0-9]{64}$' AND "dedupeKey" ~ '^[a-f0-9]{64}$'),
  ADD CONSTRAINT "PaymentProviderEvent_signature_check" CHECK ("signatureStatus" IN ('verified','not_supported','unverified','invalid')),
  ADD CONSTRAINT "PaymentProviderEvent_status_check" CHECK ("statusCheckStatus" IN ('pending','verified','failed','mismatch')),
  ADD CONSTRAINT "PaymentProviderEvent_attempts_check" CHECK ("attempts">=0),
  ADD CONSTRAINT "PaymentProviderEvent_amount_check" CHECK ("providerAmountP" IS NULL OR "providerAmountP">0),
  ADD CONSTRAINT "PaymentProviderEvent_currency_check" CHECK ("providerCurrency" IS NULL OR "providerCurrency"='GHS'),
  ADD CONSTRAINT "PaymentProviderEvent_verified_amount_check" CHECK ("statusCheckStatus"<>'verified' OR ("providerAmountP" IS NOT NULL AND "providerCurrency"='GHS'));

ALTER TABLE "PaymentSettlement"
  ADD CONSTRAINT "PaymentSettlement_amount_check" CHECK ("amountP">0 AND "feeP"=0 AND "totalP"="amountP"+"feeP");



CREATE FUNCTION validate_payment_intent_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status<>'pending' OR NEW."providerReference" IS NOT NULL OR NEW."settledAt" IS NOT NULL OR NEW."lastProviderCheckAt" IS NOT NULL THEN
    RAISE EXCEPTION 'New payment intents must begin pending without provider or settlement evidence' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_payment_intent_insert BEFORE INSERT ON "PaymentIntent" FOR EACH ROW EXECUTE FUNCTION validate_payment_intent_insert();

CREATE FUNCTION validate_payment_provider_event_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i "PaymentIntent"%ROWTYPE;
BEGIN
  SELECT * INTO i FROM "PaymentIntent" WHERE id=NEW."paymentIntentId";
  IF NOT FOUND OR i.provider IS DISTINCT FROM NEW.provider OR i."clientReference" IS DISTINCT FROM NEW."clientReference" THEN
    RAISE EXCEPTION 'Payment provider event does not match its intent' USING ERRCODE='check_violation';
  END IF;
  IF NEW."statusCheckStatus"<>'pending' OR NEW."processedAt" IS NOT NULL OR NEW.attempts<>0 THEN
    RAISE EXCEPTION 'New provider events must begin pending' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_payment_provider_event_insert BEFORE INSERT ON "PaymentProviderEvent" FOR EACH ROW EXECUTE FUNCTION validate_payment_provider_event_insert();

CREATE FUNCTION protect_payment_intent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='TRUNCATE' OR TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Payment intent history is retained' USING ERRCODE='check_violation';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.reference IS DISTINCT FROM OLD.reference
    OR NEW."clientReference" IS DISTINCT FROM OLD."clientReference"
    OR NEW.provider IS DISTINCT FROM OLD.provider
    OR NEW.mode IS DISTINCT FROM OLD.mode
    OR NEW.direction IS DISTINCT FROM OLD.direction
    OR NEW.purpose IS DISTINCT FROM OLD.purpose
    OR NEW."userId" IS DISTINCT FROM OLD."userId"
    OR NEW."walletId" IS DISTINCT FROM OLD."walletId"
    OR NEW."loanId" IS DISTINCT FROM OLD."loanId"
    OR NEW."requestedByUserId" IS DISTINCT FROM OLD."requestedByUserId"
    OR NEW."amountP" IS DISTINCT FROM OLD."amountP"
    OR NEW."feeP" IS DISTINCT FROM OLD."feeP"
    OR NEW."totalP" IS DISTINCT FROM OLD."totalP"
    OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW."idempotencyKey" IS DISTINCT FROM OLD."idempotencyKey"
    OR NEW."requestHash" IS DISTINCT FROM OLD."requestHash"
    OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
  THEN RAISE EXCEPTION 'Payment intent identity and amount are immutable' USING ERRCODE='check_violation'; END IF;
  IF OLD."providerReference" IS NOT NULL AND NEW."providerReference" IS DISTINCT FROM OLD."providerReference" THEN
    RAISE EXCEPTION 'Payment provider reference cannot be replaced' USING ERRCODE='check_violation';
  END IF;
  IF OLD.status='pending' AND NEW.status NOT IN ('pending','processing','failed','cancelled','expired','review') THEN
    RAISE EXCEPTION 'Invalid payment intent transition from pending' USING ERRCODE='check_violation';
  ELSIF OLD.status='processing' AND NEW.status NOT IN ('processing','success','failed','cancelled','expired','review') THEN
    RAISE EXCEPTION 'Invalid payment intent transition from processing' USING ERRCODE='check_violation';
  ELSIF OLD.status NOT IN ('pending','processing') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Terminal payment intent status cannot regress' USING ERRCODE='check_violation';
  END IF;
  IF NEW.status='success' AND (NEW."settledAt" IS NULL OR NOT EXISTS (SELECT 1 FROM "PaymentSettlement" s WHERE s."paymentIntentId"=NEW.id)) THEN
    RAISE EXCEPTION 'Payment intent cannot succeed without immutable settlement evidence' USING ERRCODE='check_violation';
  END IF;
  IF OLD."settledAt" IS NOT NULL AND NEW."settledAt" IS DISTINCT FROM OLD."settledAt" THEN
    RAISE EXCEPTION 'Payment settlement timestamp is immutable' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER protect_payment_intent_update BEFORE UPDATE ON "PaymentIntent" FOR EACH ROW EXECUTE FUNCTION protect_payment_intent();
CREATE TRIGGER protect_payment_intent_delete BEFORE DELETE ON "PaymentIntent" FOR EACH ROW EXECUTE FUNCTION protect_payment_intent();
CREATE TRIGGER protect_payment_intent_truncate BEFORE TRUNCATE ON "PaymentIntent" FOR EACH STATEMENT EXECUTE FUNCTION protect_payment_intent();

CREATE FUNCTION protect_payment_provider_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='TRUNCATE' OR TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Payment provider evidence is retained' USING ERRCODE='check_violation';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW."paymentIntentId" IS DISTINCT FROM OLD."paymentIntentId"
    OR NEW.provider IS DISTINCT FROM OLD.provider
    OR NEW."dedupeKey" IS DISTINCT FROM OLD."dedupeKey"
    OR NEW."eventType" IS DISTINCT FROM OLD."eventType"
    OR NEW."clientReference" IS DISTINCT FROM OLD."clientReference"
    OR NEW."providerReference" IS DISTINCT FROM OLD."providerReference"
    OR NEW."providerStatus" IS DISTINCT FROM OLD."providerStatus"
    OR NEW."providerAmountP" IS DISTINCT FROM OLD."providerAmountP"
    OR NEW."providerCurrency" IS DISTINCT FROM OLD."providerCurrency"
    OR NEW."payloadHash" IS DISTINCT FROM OLD."payloadHash"
    OR NEW."signatureStatus" IS DISTINCT FROM OLD."signatureStatus"
    OR NEW."receivedAt" IS DISTINCT FROM OLD."receivedAt"
  THEN RAISE EXCEPTION 'Payment provider event evidence is immutable' USING ERRCODE='check_violation'; END IF;
  IF OLD."statusCheckStatus"<>'pending' AND NEW."statusCheckStatus" IS DISTINCT FROM OLD."statusCheckStatus" THEN
    RAISE EXCEPTION 'Payment provider event processing status cannot regress' USING ERRCODE='check_violation';
  END IF;
  IF NEW.attempts<OLD.attempts OR (OLD."processedAt" IS NOT NULL AND NEW."processedAt" IS DISTINCT FROM OLD."processedAt") THEN
    RAISE EXCEPTION 'Payment provider event processing evidence is monotonic' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER protect_payment_provider_event_update BEFORE UPDATE ON "PaymentProviderEvent" FOR EACH ROW EXECUTE FUNCTION protect_payment_provider_event();
CREATE TRIGGER protect_payment_provider_event_delete BEFORE DELETE ON "PaymentProviderEvent" FOR EACH ROW EXECUTE FUNCTION protect_payment_provider_event();
CREATE TRIGGER protect_payment_provider_event_truncate BEFORE TRUNCATE ON "PaymentProviderEvent" FOR EACH STATEMENT EXECUTE FUNCTION protect_payment_provider_event();

CREATE FUNCTION validate_payment_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i "PaymentIntent"%ROWTYPE; t "Txn"%ROWTYPE; w "Wallet"%ROWTYPE; j "JournalEntry"%ROWTYPE;
        debit_total bigint; credit_total bigint; line_count bigint; invalid_count bigint;
BEGIN
  SELECT * INTO i FROM "PaymentIntent" WHERE id=NEW."paymentIntentId" FOR UPDATE;
  IF NOT FOUND OR i.status<>'processing' OR i.direction<>'collection' OR i.purpose<>'wallet_deposit'
    OR i."userId" IS DISTINCT FROM NEW."userId" OR i."walletId" IS DISTINCT FROM NEW."walletId"
    OR i."amountP" IS DISTINCT FROM NEW."amountP" OR i."feeP" IS DISTINCT FROM NEW."feeP"
    OR i."totalP" IS DISTINCT FROM NEW."totalP" OR NEW."feeP"<>0
  THEN RAISE EXCEPTION 'Payment settlement does not match a processing wallet collection' USING ERRCODE='check_violation'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "PaymentProviderEvent" e
    WHERE e."paymentIntentId"=i.id AND e.provider=i.provider
      AND e."clientReference"=i."clientReference" AND e."statusCheckStatus"='verified'
      AND lower(coalesce(e."providerStatus",'')) IN ('paid','success','successful','completed')
      AND e."providerAmountP"=i."totalP" AND e."providerCurrency"='GHS'
      AND (i."providerReference" IS NULL OR e."providerReference" IS NOT DISTINCT FROM i."providerReference")
  ) THEN RAISE EXCEPTION 'Payment settlement requires a verified provider status event' USING ERRCODE='check_violation'; END IF;
  SELECT * INTO t FROM "Txn" WHERE reference=NEW."txnReference";
  SELECT * INTO w FROM "Wallet" WHERE id=NEW."walletId";
  SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=NEW."journalEntryNo";
  IF t.id IS NULL OR w.id IS NULL OR j.id IS NULL THEN
    RAISE EXCEPTION 'Payment settlement requires transaction, wallet and journal evidence' USING ERRCODE='check_violation';
  END IF;
  IF t."userId" IS DISTINCT FROM NEW."userId" OR t.type<>'deposit' OR t.status<>'completed'
    OR t."amountP" IS DISTINCT FROM NEW."amountP" OR t.currency<>'GHS'
    OR w."userId" IS DISTINCT FROM NEW."userId" OR w.currency<>'GHS' OR w.status<>'active'
    OR w."balanceP" IS DISTINCT FROM t."balanceAfterP"
    OR j.source IS DISTINCT FROM ('wallet_deposit:'||i.reference)
  THEN RAISE EXCEPTION 'Payment settlement transaction, wallet or journal identity mismatch' USING ERRCODE='check_violation'; END IF;
  SELECT coalesce(sum("debitP"),0),coalesce(sum("creditP"),0),count(*),
    count(*) FILTER (WHERE "debitP"<0 OR "creditP"<0 OR ("debitP">0)=("creditP">0)
      OR ("debitP">0 AND account<>'1020 Mobile money settlement float')
      OR ("creditP">0 AND account<>'2030 Member Wallet Liability'))
  INTO debit_total,credit_total,line_count,invalid_count
  FROM "JournalLine" WHERE "entryId"=j.id;
  IF debit_total<>NEW."totalP" OR credit_total<>NEW."totalP" OR line_count<>2 OR invalid_count<>0 THEN
    RAISE EXCEPTION 'Payment settlement journal amount or classification mismatch' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_payment_settlement_insert BEFORE INSERT ON "PaymentSettlement" FOR EACH ROW EXECUTE FUNCTION validate_payment_settlement();

CREATE FUNCTION retain_payment_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Payment settlement evidence is immutable' USING ERRCODE='check_violation';
END $$;
CREATE TRIGGER retain_payment_settlement_update BEFORE UPDATE ON "PaymentSettlement" FOR EACH ROW EXECUTE FUNCTION retain_payment_settlement();
CREATE TRIGGER retain_payment_settlement_delete BEFORE DELETE ON "PaymentSettlement" FOR EACH ROW EXECUTE FUNCTION retain_payment_settlement();
CREATE TRIGGER retain_payment_settlement_truncate BEFORE TRUNCATE ON "PaymentSettlement" FOR EACH STATEMENT EXECUTE FUNCTION retain_payment_settlement();
