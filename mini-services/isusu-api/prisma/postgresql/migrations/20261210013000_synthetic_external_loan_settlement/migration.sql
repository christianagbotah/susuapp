-- Zero-fee fixture settlement is permitted only in the disposable CI database.
-- Production activation guard remains fail-closed. No fee policy is inferred.
CREATE TABLE "LoanExternalPayoutSettlement" (
 id TEXT PRIMARY KEY,
 "claimId" TEXT NOT NULL REFERENCES "LoanExternalPayoutClaim"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "statementReference" TEXT NOT NULL CHECK ("statementReference" ~ '^[A-Za-z0-9_.-]{1,150}$'),
 "statementHash" TEXT NOT NULL CHECK ("statementHash" ~ '^[a-f0-9]{64}$'),
 "sourceHash" TEXT NOT NULL CHECK ("sourceHash" ~ '^[a-f0-9]{64}$'),
 "amountP" INTEGER NOT NULL CHECK ("amountP">0),
 "networkReference" TEXT NOT NULL CHECK ("networkReference" ~ '^[A-Za-z0-9_.-]{1,150}$'),
 "postedBy" TEXT NOT NULL,
 "journalEntryNo" TEXT NOT NULL REFERENCES "JournalEntry"("entryNo") ON DELETE RESTRICT ON UPDATE CASCADE,
 "activatedAt" TIMESTAMP(3) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "LoanExternalPayoutSettlement_claimId_key" ON "LoanExternalPayoutSettlement"("claimId");
CREATE UNIQUE INDEX "LoanExternalPayoutSettlement_statementReference_key" ON "LoanExternalPayoutSettlement"("statementReference");
CREATE UNIQUE INDEX "LoanExternalPayoutSettlement_statementHash_key" ON "LoanExternalPayoutSettlement"("statementHash");
CREATE UNIQUE INDEX "LoanExternalPayoutSettlement_networkReference_key" ON "LoanExternalPayoutSettlement"("networkReference");
CREATE UNIQUE INDEX "LoanExternalPayoutSettlement_journalEntryNo_key" ON "LoanExternalPayoutSettlement"("journalEntryNo");

CREATE FUNCTION protect_synthetic_external_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c "LoanExternalPayoutClaim"%ROWTYPE; r "LoanExternalPayoutReview"%ROWTYPE; l "Loan"%ROWTYPE; j "JournalEntry"%ROWTYPE;
BEGIN
 IF TG_OP<>'INSERT' OR current_database()<>'isusu_ci' OR current_user<>'isusu_ci' THEN
 RAISE EXCEPTION 'Synthetic external settlement only; immutable evidence' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO c FROM "LoanExternalPayoutClaim" WHERE id=NEW."claimId" FOR UPDATE;
 IF NOT FOUND OR c.status<>'accepted' OR c."claimedBy"<>NEW."postedBy" OR NEW."activatedAt"<c."acceptedAt" OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."postedBy" AND role='accountant') THEN
 RAISE EXCEPTION 'Accepted independent claim required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO r FROM "LoanExternalPayoutReview" WHERE id=c."reviewId";
 IF NOT FOUND OR r.status<>'reviewed' OR r."reviewedBy" IS DISTINCT FROM NEW."postedBy" OR r."preparedBy"=NEW."postedBy" OR r."amountP"<>NEW."amountP" THEN
 RAISE EXCEPTION 'Matching independent review required' USING ERRCODE='check_violation'; END IF;
 PERFORM validate_external_loan_review_source(r);
 SELECT * INTO l FROM "Loan" WHERE id=c."loanId";
 IF l."amountP"<>NEW."amountP" OR (l."quoteJson"::jsonb->>'feeP')::integer IS DISTINCT FROM 0 OR l."totalPaidP"<>0 OR
 NOT EXISTS(SELECT 1 FROM "LoanExternalPayoutObservation" WHERE "claimId"=c.id AND "currencyEvidence"='explicit_match')
 OR EXISTS(SELECT 1 FROM "LoanExternalPayoutObservation" WHERE "claimId"=c.id AND ("providerReference" IS DISTINCT FROM c."providerReference" OR "amountP"<>NEW."amountP" OR "feeP"<>0 OR "networkReference"<>NEW."networkReference"))
 THEN RAISE EXCEPTION 'Consistent zero-fee explicit currency evidence required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=NEW."journalEntryNo";
 IF NOT FOUND OR j.source IS DISTINCT FROM 'synthetic_external_loan_payout:'||c.id OR j."postedByUserId" IS DISTINCT FROM NEW."postedBy" OR
 (SELECT count(*) FROM "JournalLine" WHERE "entryId"=j.id)<>2 OR
 NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=j.id AND account='1040 Loan Portfolio' AND "debitP"=NEW."amountP" AND "creditP"=0) OR
 NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "entryId"=j.id AND account='1020 Mobile money settlement float' AND "debitP"=0 AND "creditP"=NEW."amountP")
 THEN RAISE EXCEPTION 'Exact balanced settlement journal required' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER synthetic_external_settlement_guard BEFORE INSERT OR UPDATE OR DELETE ON "LoanExternalPayoutSettlement" FOR EACH ROW EXECUTE FUNCTION protect_synthetic_external_settlement();
CREATE TRIGGER synthetic_external_settlement_truncate BEFORE TRUNCATE ON "LoanExternalPayoutSettlement" FOR EACH STATEMENT EXECUTE FUNCTION protect_synthetic_external_settlement();

CREATE OR REPLACE FUNCTION prevent_claimed_loan_activation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.status IS DISTINCT FROM OLD.status OR NEW."disbursedAt" IS DISTINCT FROM OLD."disbursedAt"
 OR NEW."quoteJson" IS DISTINCT FROM OLD."quoteJson" OR NEW."amountP" IS DISTINCT FROM OLD."amountP"
 OR NEW."applicantId" IS DISTINCT FROM OLD."applicantId")
 AND EXISTS(SELECT 1 FROM "LoanExternalPayoutClaim" WHERE "loanId"=OLD.id) THEN
 IF current_database()='isusu_ci' AND current_user='isusu_ci' AND OLD.status='approved' AND OLD."disbursedAt" IS NULL
 AND NEW.status='active' AND NEW."disbursementMethod"='momo' AND NEW."quoteJson" IS NOT DISTINCT FROM OLD."quoteJson"
 AND NEW."amountP"=OLD."amountP" AND NEW."applicantId"=OLD."applicantId"
 AND EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" s JOIN "LoanExternalPayoutClaim" c ON c.id=s."claimId"
 WHERE c."loanId"=OLD.id AND s."activatedAt"=NEW."disbursedAt")
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Outstanding external payout claim requires reconciliation; no activation authority' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;

-- At commit a receipt must have its matching loan/application/approval state.
CREATE FUNCTION check_synthetic_external_settlement_commit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "LoanExternalPayoutClaim" c JOIN "Loan" l ON l.id=c."loanId"
 JOIN "LoanApplication" a ON a."loanId"=l.id JOIN "LoanApprovalRequest" b ON b."applicationId"=a.id
 WHERE c.id=NEW."claimId" AND l.status='active' AND l."disbursedAt"=NEW."activatedAt"
 AND l."disbursementMethod"='momo' AND a.stage='disbursed' AND b.status='disbursed')
 THEN RAISE EXCEPTION 'Synthetic settlement and activation must commit together' USING ERRCODE='check_violation'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER synthetic_external_settlement_commit AFTER INSERT ON "LoanExternalPayoutSettlement"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_synthetic_external_settlement_commit();

-- Reject orphan or non-CI fixture journal entries and protect their posted lines.
CREATE FUNCTION check_synthetic_external_journal_commit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source LIKE 'synthetic_external_loan_payout:%' AND
 (current_database()<>'isusu_ci' OR current_user<>'isusu_ci' OR NOT EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" WHERE "journalEntryNo"=NEW."entryNo"))
 THEN RAISE EXCEPTION 'Synthetic journal requires atomic settlement' USING ERRCODE='check_violation'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER synthetic_external_journal_commit AFTER INSERT OR UPDATE ON "JournalEntry"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_synthetic_external_journal_commit();
CREATE FUNCTION retain_synthetic_external_journal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='TRUNCATE' THEN
 IF EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement") THEN RAISE EXCEPTION 'Synthetic settlement journal retained' USING ERRCODE='check_violation'; END IF;
 RETURN NULL;
 END IF;
 IF TG_TABLE_NAME='JournalEntry' THEN
 IF EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" WHERE "journalEntryNo"=OLD."entryNo") THEN RAISE EXCEPTION 'Synthetic settlement journal retained' USING ERRCODE='check_violation'; END IF;
 ELSE
 IF (TG_OP<>'INSERT' AND EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" s JOIN "JournalEntry" j ON j."entryNo"=s."journalEntryNo" WHERE j.id=OLD."entryId"))
 OR (TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM "LoanExternalPayoutSettlement" s JOIN "JournalEntry" j ON j."entryNo"=s."journalEntryNo" WHERE j.id=NEW."entryId"))
 THEN RAISE EXCEPTION 'Synthetic settlement journal lines retained' USING ERRCODE='check_violation'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER retain_synthetic_external_journal_entry BEFORE UPDATE OR DELETE ON "JournalEntry" FOR EACH ROW EXECUTE FUNCTION retain_synthetic_external_journal();
CREATE TRIGGER retain_synthetic_external_journal_line BEFORE INSERT OR UPDATE OR DELETE ON "JournalLine" FOR EACH ROW EXECUTE FUNCTION retain_synthetic_external_journal();
CREATE TRIGGER retain_synthetic_external_journal_line_truncate BEFORE TRUNCATE ON "JournalLine" FOR EACH STATEMENT EXECUTE FUNCTION retain_synthetic_external_journal();
