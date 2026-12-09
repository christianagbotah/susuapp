CREATE TABLE "PaystackCallbackEvidence" (
 id TEXT PRIMARY KEY, "paymentIntentId" TEXT NOT NULL UNIQUE REFERENCES "PaymentIntent"(id),
 "clientReference" TEXT NOT NULL UNIQUE CHECK("clientReference" ~ '^[A-Za-z0-9.-]{1,150}$'),
 "amountP" INTEGER NOT NULL CHECK("amountP">0), currency TEXT NOT NULL CHECK(currency='GHS'),
 "payloadHash" TEXT NOT NULL CHECK("payloadHash" ~ '^[a-f0-9]{64}$'), "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE FUNCTION protect_paystack_callback_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE i "PaymentIntent"%ROWTYPE;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Authenticated callback evidence retained' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO i FROM "PaymentIntent" WHERE id=NEW."paymentIntentId" FOR UPDATE;
 IF NOT FOUND OR i.provider<>'paystack' OR i.mode<>'sandbox' OR i.direction<>'collection' OR i.purpose<>'wallet_deposit' OR i.status NOT IN ('processing','success') OR i."providerReference" IS DISTINCT FROM NEW."clientReference" OR i."clientReference"<>NEW."clientReference" OR i.currency<>NEW.currency OR i."feeP"<>0 OR i."totalP"<>NEW."amountP" OR i."amountP"<>NEW."amountP" THEN RAISE EXCEPTION 'Exact bound sandbox collection required' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER paystack_callback_evidence_guard BEFORE INSERT OR UPDATE OR DELETE ON "PaystackCallbackEvidence" FOR EACH ROW EXECUTE FUNCTION protect_paystack_callback_evidence();
CREATE TRIGGER paystack_callback_evidence_no_truncate BEFORE TRUNCATE ON "PaystackCallbackEvidence" FOR EACH STATEMENT EXECUTE FUNCTION protect_paystack_callback_evidence();
