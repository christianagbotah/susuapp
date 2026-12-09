-- Proposal/review evidence only. No reduction of a contractual debt or journal authority.
CREATE TABLE "LoanResolutionReview" (
 id TEXT PRIMARY KEY, "loanId" TEXT NOT NULL, "requestId" TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>0),
 kind TEXT NOT NULL CHECK(kind IN ('negotiated_settlement','write_off')),
 "recoveryP" INTEGER NOT NULL CHECK("recoveryP">=0), "principalP" INTEGER NOT NULL CHECK("principalP">=0), "interestP" INTEGER NOT NULL CHECK("interestP">=0),
 "principalRecoveryP" INTEGER NOT NULL CHECK("principalRecoveryP">=0), "interestRecoveryP" INTEGER NOT NULL CHECK("interestRecoveryP">=0),
 "principalConcessionP" INTEGER NOT NULL CHECK("principalConcessionP">=0), "interestConcessionP" INTEGER NOT NULL CHECK("interestConcessionP">=0),
 "sourceHash" TEXT NOT NULL CHECK("sourceHash" ~ '^[a-f0-9]{64}$'), "quoteHash" TEXT NOT NULL CHECK("quoteHash" ~ '^[a-f0-9]{64}$'), "postingHash" TEXT NOT NULL CHECK("postingHash" ~ '^[a-f0-9]{64}$'),
 "loanStatus" TEXT NOT NULL CHECK("loanStatus" IN ('active','defaulted')), "totalPaidP" INTEGER NOT NULL CHECK("totalPaidP">=0),
 "preparedBy" TEXT NOT NULL, "preparationNote" TEXT NOT NULL CHECK(length(btrim("preparationNote")) BETWEEN 10 AND 500),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','rejected')),
 "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("loanId",revision),
 CHECK("principalRecoveryP"::bigint+"principalConcessionP"="principalP" AND "interestRecoveryP"::bigint+"interestConcessionP"="interestP" AND "principalRecoveryP"::bigint+"interestRecoveryP"="recoveryP" AND "principalConcessionP"::bigint+"interestConcessionP">0),
 CHECK((kind='write_off' AND "loanStatus"='defaulted' AND "principalP">0 AND "recoveryP"=0) OR (kind='negotiated_settlement' AND "recoveryP">0)),
 CHECK((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR (status IN ('reviewed','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewedAt">="createdAt" AND "reviewNote" IS NOT NULL AND length(btrim("reviewNote")) BETWEEN 10 AND 500))
);
CREATE UNIQUE INDEX loan_resolution_one_pending ON "LoanResolutionReview"("loanId") WHERE status='pending';
CREATE FUNCTION protect_loan_resolution_review() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE l "Loan"%ROWTYPE; prior "LoanResolutionReview"%ROWTYPE; q jsonb; pp bigint; ip bigint; paid bigint;
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Loan resolution history retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'pending' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='admin') THEN RAISE EXCEPTION 'Administrator proposal required' USING ERRCODE='check_violation'; END IF;
 ELSE
  IF OLD.status<>'pending' OR NEW.status NOT IN ('reviewed','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent terminal review required' USING ERRCODE='check_violation'; END IF;
  IF NEW.status='rejected' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO l FROM "Loan" WHERE id=NEW."loanId" FOR UPDATE;
 IF NOT FOUND OR l.status IS DISTINCT FROM NEW."loanStatus" OR l."disbursedAt" IS NULL OR l."quoteJson" IS NULL OR l."totalPaidP" IS DISTINCT FROM NEW."totalPaidP" OR l."remainingBalanceP" IS DISTINCT FROM NEW."principalP"::bigint+NEW."interestP" OR encode(sha256(convert_to(l."quoteJson",'UTF8')),'hex')<>NEW."quoteHash" THEN RAISE EXCEPTION 'Current loan contract required' USING ERRCODE='check_violation'; END IF;
 q=l."quoteJson"::jsonb;
 SELECT coalesce(sum("principalP"),0),coalesce(sum("interestP"),0),coalesce(sum("amountP"),0) INTO pp,ip,paid FROM "LoanRepayment" WHERE "loanId"=l.id;
 IF (q->>'principalP')::bigint-pp IS DISTINCT FROM NEW."principalP"::bigint OR (q->>'interestP')::bigint-ip IS DISTINCT FROM NEW."interestP"::bigint OR paid IS DISTINCT FROM NEW."totalPaidP"::bigint THEN RAISE EXCEPTION 'Current repayment totals required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT * INTO prior FROM "LoanResolutionReview" WHERE "loanId"=l.id ORDER BY revision DESC LIMIT 1;
  IF FOUND THEN IF prior.status='pending' OR NEW.revision<>prior.revision+1 OR (prior.status='reviewed' AND prior."sourceHash"=NEW."sourceHash") THEN RAISE EXCEPTION 'Prior review must be resolved; unchanged reviewed source cannot repeat' USING ERRCODE='check_violation'; END IF;
  ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER loan_resolution_review_guard BEFORE INSERT OR UPDATE OR DELETE ON "LoanResolutionReview" FOR EACH ROW EXECUTE FUNCTION protect_loan_resolution_review();
CREATE TRIGGER loan_resolution_review_no_truncate BEFORE TRUNCATE ON "LoanResolutionReview" FOR EACH STATEMENT EXECUTE FUNCTION protect_loan_resolution_review();
