-- Synthetic settlement is an isolated fixture, not a customer loan lifecycle.
-- Preserve the exact observation set and disallow unsupported financial mutations.
CREATE FUNCTION seal_external_payout_observation_set() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM "LoanExternalPayoutClaim" WHERE id=NEW."claimId" FOR UPDATE;
 IF EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" WHERE "claimId"=NEW."claimId") THEN
  RAISE EXCEPTION 'Settled synthetic evidence set sealed; later evidence requires separate reconciliation' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER a_seal_external_payout_observations BEFORE INSERT ON "LoanExternalPayoutObservation" FOR EACH ROW EXECUTE FUNCTION seal_external_payout_observation_set();

CREATE FUNCTION prevent_synthetic_loan_lifecycle_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."disbursedAt" IS NOT NULL AND
 EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" s JOIN "LoanExternalPayoutClaim" c ON c.id=s."claimId" WHERE c."loanId"=OLD.id)
 AND (NEW.status,NEW."totalPaidP",NEW."remainingBalanceP",NEW."nextPaymentDate",NEW."startDate",NEW."endDate",NEW."disbursementMethod",NEW."term",NEW."termUnit",NEW."interestRate",NEW."monthlyPaymentP")
 IS DISTINCT FROM
 (OLD.status,OLD."totalPaidP",OLD."remainingBalanceP",OLD."nextPaymentDate",OLD."startDate",OLD."endDate",OLD."disbursementMethod",OLD."term",OLD."termUnit",OLD."interestRate",OLD."monthlyPaymentP")
 THEN RAISE EXCEPTION 'Synthetic external settlement lifecycle not commissioned' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prevent_synthetic_loan_lifecycle BEFORE UPDATE ON "Loan" FOR EACH ROW EXECUTE FUNCTION prevent_synthetic_loan_lifecycle_mutation();

CREATE FUNCTION prevent_synthetic_loan_repayment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM "Loan" WHERE id=NEW."loanId" FOR UPDATE;
 IF EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" s JOIN "LoanExternalPayoutClaim" c ON c.id=s."claimId" WHERE c."loanId"=NEW."loanId") THEN
  RAISE EXCEPTION 'Synthetic external loan cannot accept repayment' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prevent_synthetic_loan_repayment BEFORE INSERT OR UPDATE ON "LoanRepayment" FOR EACH ROW EXECUTE FUNCTION prevent_synthetic_loan_repayment();

CREATE FUNCTION prevent_synthetic_payout_reversal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" WHERE NEW.source='reversal:'||"journalEntryNo") THEN
  RAISE EXCEPTION 'Synthetic external settlement reversal requires a dedicated lifecycle' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prevent_synthetic_payout_reversal BEFORE INSERT OR UPDATE ON "JournalEntry" FOR EACH ROW EXECUTE FUNCTION prevent_synthetic_payout_reversal();
