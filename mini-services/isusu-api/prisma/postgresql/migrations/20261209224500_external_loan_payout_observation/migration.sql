-- Append-only synthetic provider status observations; not financial settlement.
CREATE TABLE "LoanExternalPayoutObservation" (
 id TEXT PRIMARY KEY,
 "claimId" TEXT NOT NULL REFERENCES "LoanExternalPayoutClaim"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "payloadHash" TEXT NOT NULL CHECK ("payloadHash" ~ '^[a-f0-9]{64}$'),
 "providerReference" TEXT NOT NULL CHECK ("providerReference" ~ '^[A-Za-z0-9_.-]{1,150}$'),
 "networkReference" TEXT NOT NULL CHECK ("networkReference" ~ '^[A-Za-z0-9_.-]{1,150}$'),
 "amountP" INTEGER NOT NULL CHECK ("amountP">0),
 "feeP" INTEGER NOT NULL CHECK ("feeP">=0 AND "amountP"::bigint+"feeP"<=2147483647),
 "currencyEvidence" TEXT NOT NULL CHECK ("currencyEvidence" IN ('missing','explicit_match')),
 "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "LoanExternalPayoutObservation_claimId_payloadHash_key" ON "LoanExternalPayoutObservation"("claimId","payloadHash");
CREATE FUNCTION validate_external_payout_observation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c "LoanExternalPayoutClaim"%ROWTYPE; r "LoanExternalPayoutReview"%ROWTYPE;
BEGIN
 SELECT * INTO c FROM "LoanExternalPayoutClaim" WHERE id=NEW."claimId" FOR SHARE;
 IF NOT FOUND OR c.status<>'accepted' OR c."providerReference" IS DISTINCT FROM NEW."providerReference" OR NEW."observedAt"<c."acceptedAt" THEN
 RAISE EXCEPTION 'Bound provider acknowledgement required' USING ERRCODE='check_violation';
 END IF;
 SELECT * INTO r FROM "LoanExternalPayoutReview" WHERE id=c."reviewId";
 IF NOT FOUND OR r."amountP"<>NEW."amountP" THEN
 RAISE EXCEPTION 'Observation must match original review amount' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION retain_external_payout_observation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Payout observation history is immutable' USING ERRCODE='check_violation';
END $$;
CREATE TRIGGER external_payout_observation_insert BEFORE INSERT ON "LoanExternalPayoutObservation" FOR EACH ROW EXECUTE FUNCTION validate_external_payout_observation();
CREATE TRIGGER external_payout_observation_update_delete BEFORE UPDATE OR DELETE ON "LoanExternalPayoutObservation" FOR EACH ROW EXECUTE FUNCTION retain_external_payout_observation();
CREATE TRIGGER external_payout_observation_truncate BEFORE TRUNCATE ON "LoanExternalPayoutObservation" FOR EACH STATEMENT EXECUTE FUNCTION retain_external_payout_observation();
