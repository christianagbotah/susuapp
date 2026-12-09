CREATE TABLE "LoanRepaymentCorrectionReview" (
 id TEXT PRIMARY KEY, "loanId" TEXT NOT NULL, "receiptId" TEXT NOT NULL, reference TEXT NOT NULL,
 "sourceHash" TEXT NOT NULL CHECK("sourceHash" ~ '^[a-f0-9]{64}$'), "requestId" TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>0),
 "amountP" INTEGER NOT NULL CHECK("amountP">0), "principalP" INTEGER NOT NULL CHECK("principalP">=0), "interestP" INTEGER NOT NULL CHECK("interestP">=0),
 "paidP" INTEGER NOT NULL CHECK("paidP">=0), "remainingP" INTEGER NOT NULL CHECK("remainingP">=0), "loanStatus" TEXT NOT NULL CHECK("loanStatus" IN ('active','repaid')),
 "restoredPaidP" INTEGER NOT NULL CHECK("restoredPaidP">=0), "restoredRemainingP" INTEGER NOT NULL CHECK("restoredRemainingP">0),
 "restoredNextDueDate" TEXT NOT NULL CHECK("restoredNextDueDate" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'), "restoredStatus" TEXT NOT NULL CHECK("restoredStatus"='active'),
 "preparedBy" TEXT NOT NULL, "preparationNote" TEXT NOT NULL CHECK(length(btrim("preparationNote")) BETWEEN 10 AND 500),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','rejected')), "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE("loanId",revision),
 CHECK("principalP"::bigint+"interestP"="amountP" AND "paidP"::bigint-"amountP"="restoredPaidP" AND "remainingP"::bigint+"amountP"="restoredRemainingP" AND ("loanStatus"='repaid')=("remainingP"=0)),
 CHECK((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR (status IN ('reviewed','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewedAt">="createdAt" AND "reviewNote" IS NOT NULL AND length(btrim("reviewNote")) BETWEEN 10 AND 500))
);
CREATE UNIQUE INDEX repayment_correction_pending ON "LoanRepaymentCorrectionReview"("loanId") WHERE status='pending';
CREATE FUNCTION protect_repayment_correction_review() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE l "Loan"%ROWTYPE; r "LoanRepayment"%ROWTYPE; prior "LoanRepaymentCorrectionReview"%ROWTYPE;
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Repayment correction evidence retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'pending' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='admin') THEN RAISE EXCEPTION 'Administrator proposal required' USING ERRCODE='check_violation'; END IF;
 ELSE
  IF OLD.status<>'pending' OR NEW.status NOT IN ('reviewed','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent terminal review required' USING ERRCODE='check_violation'; END IF;
  IF NEW.status='rejected' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO l FROM "Loan" WHERE id=NEW."loanId" FOR UPDATE;
 IF NOT FOUND OR l.status IS DISTINCT FROM NEW."loanStatus" OR l."totalPaidP" IS DISTINCT FROM NEW."paidP" OR l."remainingBalanceP" IS DISTINCT FROM NEW."remainingP" OR l."quoteJson" IS NULL OR l."disbursedAt" IS NULL THEN RAISE EXCEPTION 'Current loan evidence required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO r FROM "LoanRepayment" WHERE id=NEW."receiptId";
 IF NOT FOUND OR r."loanId"<>l.id OR r.reference<>NEW.reference OR r."amountP"<>NEW."amountP" OR r."principalP"<>NEW."principalP" OR r."interestP"<>NEW."interestP" OR r."remainingP"<>NEW."remainingP" OR EXISTS(SELECT 1 FROM "LoanRepayment" WHERE "loanId"=l.id AND "remainingP"<r."remainingP") OR (SELECT count(*) FROM "LoanRepayment" WHERE "loanId"=l.id AND "remainingP"=r."remainingP")<>1 OR EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||r."journalEntryNo") THEN RAISE EXCEPTION 'Exact latest unreversed receipt required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT * INTO prior FROM "LoanRepaymentCorrectionReview" WHERE "loanId"=l.id ORDER BY revision DESC LIMIT 1;
  IF FOUND THEN IF prior.status='pending' OR NEW.revision<>prior.revision+1 OR (prior.status='reviewed' AND prior."sourceHash"=NEW."sourceHash") THEN RAISE EXCEPTION 'Prior evidence must be resolved or changed' USING ERRCODE='check_violation'; END IF;
  ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER repayment_correction_review_guard BEFORE INSERT OR UPDATE OR DELETE ON "LoanRepaymentCorrectionReview" FOR EACH ROW EXECUTE FUNCTION protect_repayment_correction_review();
CREATE TRIGGER repayment_correction_review_no_truncate BEFORE TRUNCATE ON "LoanRepaymentCorrectionReview" FOR EACH STATEMENT EXECUTE FUNCTION protect_repayment_correction_review();
