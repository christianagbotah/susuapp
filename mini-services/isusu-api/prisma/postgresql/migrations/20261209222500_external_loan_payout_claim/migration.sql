-- Evidence-only durable claim for a disposable external loan payout rehearsal.
-- One claim per loan, no reopening, no provider settlement or financial posting.
CREATE TABLE "LoanExternalPayoutClaim" (
 id TEXT PRIMARY KEY,
 "loanId" TEXT NOT NULL REFERENCES "Loan"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "reviewId" TEXT NOT NULL REFERENCES "LoanExternalPayoutReview"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "clientReference" TEXT NOT NULL CHECK ("clientReference" ~ '^[A-Za-z0-9]{1,36}$'),
 "claimHash" TEXT NOT NULL CHECK ("claimHash" ~ '^[a-f0-9]{64}$'),
 "claimedBy" TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed','accepted')),
 "providerReference" TEXT CHECK ("providerReference" ~ '^[A-Za-z0-9_.-]{1,150}$' AND "providerReference"<>"clientReference"),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "acceptedAt" TIMESTAMP(3),
 CHECK ((status='claimed' AND "providerReference" IS NULL AND "acceptedAt" IS NULL) OR
 (status='accepted' AND "providerReference" IS NOT NULL AND "acceptedAt" IS NOT NULL AND "acceptedAt">="createdAt"))
);
CREATE UNIQUE INDEX "LoanExternalPayoutClaim_loanId_key" ON "LoanExternalPayoutClaim"("loanId");
CREATE UNIQUE INDEX "LoanExternalPayoutClaim_reviewId_key" ON "LoanExternalPayoutClaim"("reviewId");
CREATE UNIQUE INDEX "LoanExternalPayoutClaim_clientReference_key" ON "LoanExternalPayoutClaim"("clientReference");
CREATE UNIQUE INDEX "LoanExternalPayoutClaim_claimHash_key" ON "LoanExternalPayoutClaim"("claimHash");
CREATE UNIQUE INDEX "LoanExternalPayoutClaim_providerReference_key" ON "LoanExternalPayoutClaim"("providerReference");
CREATE FUNCTION validate_external_payout_claim() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "LoanExternalPayoutReview"%ROWTYPE;
BEGIN
 SELECT * INTO r FROM "LoanExternalPayoutReview" WHERE id=NEW."reviewId";
 IF NOT FOUND OR r."loanId"<>NEW."loanId" OR r.channel<>'momo' OR r.status<>'reviewed'
 OR r."reviewedBy" IS NULL OR r."reviewedBy"=r."preparedBy" OR NEW."claimedBy"<>r."reviewedBy"
 OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."claimedBy" AND role='accountant')
 OR EXISTS(SELECT 1 FROM "LoanExternalPayoutReview" x WHERE x."loanId"=r."loanId" AND x.revision>r.revision)
 OR NEW.status<>'claimed' THEN
 RAISE EXCEPTION 'Current independent mobile payout review required' USING ERRCODE='check_violation';
 END IF;
 PERFORM validate_external_loan_review_source(r);
 RETURN NEW;
END $$;
CREATE FUNCTION protect_external_payout_claim() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Payout claim history retained' USING ERRCODE='check_violation'; END IF;
 IF OLD.status<>'claimed' OR NEW.status<>'accepted' OR
 (to_jsonb(OLD)-ARRAY['status','providerReference','acceptedAt']) IS DISTINCT FROM
 (to_jsonb(NEW)-ARRAY['status','providerReference','acceptedAt']) THEN
 RAISE EXCEPTION 'Original claim immutable; acknowledgement only once' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION prevent_claimed_loan_activation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.status IS DISTINCT FROM OLD.status OR NEW."disbursedAt" IS DISTINCT FROM OLD."disbursedAt"
 OR NEW."quoteJson" IS DISTINCT FROM OLD."quoteJson" OR NEW."amountP" IS DISTINCT FROM OLD."amountP"
 OR NEW."applicantId" IS DISTINCT FROM OLD."applicantId")
 AND EXISTS(SELECT 1 FROM "LoanExternalPayoutClaim" WHERE "loanId"=OLD.id) THEN
 RAISE EXCEPTION 'Outstanding external payout claim requires reconciliation; no activation authority' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER external_payout_claim_insert BEFORE INSERT ON "LoanExternalPayoutClaim" FOR EACH ROW EXECUTE FUNCTION validate_external_payout_claim();
CREATE TRIGGER external_payout_claim_update_delete BEFORE UPDATE OR DELETE ON "LoanExternalPayoutClaim" FOR EACH ROW EXECUTE FUNCTION protect_external_payout_claim();
CREATE TRIGGER external_payout_claim_truncate BEFORE TRUNCATE ON "LoanExternalPayoutClaim" FOR EACH STATEMENT EXECUTE FUNCTION protect_external_payout_claim();
CREATE TRIGGER claimed_loan_activation_guard BEFORE UPDATE ON "Loan" FOR EACH ROW EXECUTE FUNCTION prevent_claimed_loan_activation();
