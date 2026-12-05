-- Tighten durable payment state and ownership invariants before provider integration.
-- Invalid historical rows fail migration rather than being rewritten.
ALTER TABLE "PaymentIntent"
 ADD CONSTRAINT "PaymentIntent_purpose_direction_check" CHECK (
  (direction='collection' AND purpose IN ('wallet_deposit','loan_repayment','susu_contribution'))
  OR (direction='disbursement' AND purpose IN ('loan_disbursement','susu_payout'))
 ),
 ADD CONSTRAINT "PaymentIntent_settlement_state_check" CHECK (
  (status='success' AND "settledAt" IS NOT NULL AND "providerReference" IS NOT NULL AND length(trim("providerReference"))>0)
  OR (status<>'success' AND "settledAt" IS NULL)
 );
ALTER TABLE "PaymentProviderEvent"
 ADD CONSTRAINT "PaymentProviderEvent_verified_processing_check" CHECK (
  "statusCheckStatus"<>'verified' OR (
    "processedAt" IS NOT NULL AND attempts>0 AND "providerReference" IS NOT NULL
    AND length(trim("providerReference"))>0
    AND ("signatureStatus"='verified' OR (provider='hubtel' AND "signatureStatus"='not_supported'))
  )
 );
CREATE FUNCTION validate_wallet_collection_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.purpose='wallet_deposit' AND NOT EXISTS (
  SELECT 1 FROM "Wallet" w JOIN "User" u ON u.id=w."userId"
  WHERE w.id=NEW."walletId" AND w."userId"=NEW."userId"
    AND w.type='main' AND w.status='active' AND w.currency='GHS'
    AND u.role='customer'
 ) THEN
  RAISE EXCEPTION 'Wallet collection requires an active owned GHS customer main wallet' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_wallet_collection_owner_insert BEFORE INSERT ON "PaymentIntent"
 FOR EACH ROW EXECUTE FUNCTION validate_wallet_collection_owner();
CREATE FUNCTION require_payment_settlement_provider_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM "PaymentIntent" i
   JOIN "PaymentProviderEvent" e ON e."paymentIntentId"=i.id
   WHERE i.id=NEW."paymentIntentId" AND i."providerReference" IS NOT NULL
     AND length(trim(i."providerReference"))>0
     AND e."providerReference"=i."providerReference" AND e.provider=i.provider
     AND e."clientReference"=i."clientReference" AND e."statusCheckStatus"='verified'
     AND e."processedAt" IS NOT NULL AND e.attempts>0
     AND lower(coalesce(e."providerStatus",'')) IN ('paid','success','successful','completed')
     AND e."providerAmountP"=i."totalP" AND e."providerCurrency"='GHS'
     AND (e."signatureStatus"='verified' OR (i.provider='hubtel' AND e."signatureStatus"='not_supported'))
 ) THEN
  RAISE EXCEPTION 'Settlement requires bound and verified provider identity' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_payment_settlement_provider_identity_insert BEFORE INSERT ON "PaymentSettlement"
 FOR EACH ROW EXECUTE FUNCTION require_payment_settlement_provider_identity();
