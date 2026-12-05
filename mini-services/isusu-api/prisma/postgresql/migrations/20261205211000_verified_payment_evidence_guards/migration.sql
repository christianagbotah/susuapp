-- Additive evidence constraints. Fail rather than silently repair historical inconsistencies.
ALTER TABLE "PaymentIntent"
 ADD CONSTRAINT "PaymentIntent_settled_timestamp_consistency" CHECK ((status='success')=("settledAt" IS NOT NULL));
ALTER TABLE "PaymentProviderEvent"
 ADD CONSTRAINT "PaymentProviderEvent_verified_evidence_complete" CHECK (
  "statusCheckStatus"<>'verified' OR (
   "processedAt" IS NOT NULL AND attempts>0
   AND "providerReference" IS NOT NULL AND length(btrim("providerReference"))>0
   AND "providerStatus" IS NOT NULL AND length(btrim("providerStatus"))>0
   AND ("signatureStatus"='verified' OR (provider='hubtel' AND "signatureStatus"='not_supported'))
  )
 );
-- A provider status response for another transaction must not become verified for this intent.
CREATE FUNCTION validate_verified_payment_event_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i "PaymentIntent"%ROWTYPE;
BEGIN
 IF NEW."statusCheckStatus"='verified' THEN
  SELECT * INTO i FROM "PaymentIntent" WHERE id=NEW."paymentIntentId" FOR SHARE;
  IF NOT FOUND OR i."providerReference" IS NULL OR i."providerReference" IS DISTINCT FROM NEW."providerReference"
    OR i.provider IS DISTINCT FROM NEW.provider OR i."clientReference" IS DISTINCT FROM NEW."clientReference"
  THEN RAISE EXCEPTION 'Verified provider event reference does not match its intent' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_verified_payment_event_reference BEFORE UPDATE ON "PaymentProviderEvent" FOR EACH ROW EXECUTE FUNCTION validate_verified_payment_event_reference();
-- Confirm pre-existing verified references before accepting the migration.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM "PaymentProviderEvent" e JOIN "PaymentIntent" i ON i.id=e."paymentIntentId" WHERE e."statusCheckStatus"='verified' AND (i."providerReference" IS NULL OR i."providerReference" IS DISTINCT FROM e."providerReference" OR i.provider IS DISTINCT FROM e.provider OR i."clientReference" IS DISTINCT FROM e."clientReference")) THEN
  RAISE EXCEPTION 'Existing verified payment event reference requires reconciliation' USING ERRCODE='check_violation';
 END IF;
END $$;
