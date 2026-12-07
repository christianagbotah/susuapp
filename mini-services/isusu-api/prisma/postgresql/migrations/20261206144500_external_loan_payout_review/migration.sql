-- External payout review only: no dispatch, posting or payment authority.
CREATE TABLE "LoanExternalPayoutReview" (
 id TEXT PRIMARY KEY,
 "loanId" TEXT NOT NULL REFERENCES "Loan"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "requestId" TEXT NOT NULL UNIQUE CHECK ("requestId" ~ '^[A-Za-z0-9_-]{16,128}$'),
 revision INTEGER NOT NULL CHECK (revision>0),
 channel TEXT NOT NULL CHECK (channel IN ('momo','bank')),
 "amountP" INTEGER NOT NULL CHECK ("amountP">0),
 "quoteHash" TEXT NOT NULL CHECK ("quoteHash" ~ '^[a-f0-9]{64}$'),
 "approvalId" TEXT NOT NULL,
 "appraisalId" TEXT NOT NULL,
 "preparedBy" TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','rejected')),
 "reviewedBy" TEXT,
 "reviewedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "LoanExternalPayoutReview_decision_check" CHECK ((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL) OR (status IN ('reviewed','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewedAt">="createdAt")),
 UNIQUE("loanId",revision)
);
CREATE FUNCTION validate_external_loan_review_source(r "LoanExternalPayoutReview") RETURNS void LANGUAGE plpgsql AS $$
DECLARE l "Loan"%ROWTYPE; a "LoanApplication"%ROWTYPE; b "LoanApprovalRequest"%ROWTYPE; p "LoanAppraisal"%ROWTYPE;
BEGIN
 SELECT * INTO l FROM "Loan" WHERE id=r."loanId" FOR UPDATE;
 IF NOT FOUND OR l.status<>'approved' OR l."disbursedAt" IS NOT NULL OR l."quoteJson" IS NULL OR encode(sha256(convert_to(l."quoteJson",'UTF8')),'hex')<>r."quoteHash" OR (l."quoteJson"::jsonb->>'netP')::integer IS DISTINCT FROM r."amountP" THEN RAISE EXCEPTION 'Current approved loan quotation required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO a FROM "LoanApplication" WHERE "loanId"=l.id;
 IF NOT FOUND OR a.stage<>'approved' OR a."applicantId"<>l."applicantId" OR a."amountP"<>l."amountP" THEN RAISE EXCEPTION 'Current approved application required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO b FROM "LoanApprovalRequest" WHERE "applicationId"=a.id;
 SELECT * INTO p FROM "LoanAppraisal" WHERE "applicationId"=a.id ORDER BY "createdAt" DESC,id DESC LIMIT 1;
 IF b.id IS DISTINCT FROM r."approvalId" OR b.status IS DISTINCT FROM 'approved' OR b."loanId" IS DISTINCT FROM l.id OR b."applicantId" IS DISTINCT FROM l."applicantId" OR b."amountP" IS DISTINCT FROM l."amountP" OR p.id IS DISTINCT FROM r."appraisalId" OR p.recommendation IS DISTINCT FROM 'approve' THEN RAISE EXCEPTION 'Current branch approval and appraisal required' USING ERRCODE='check_violation'; END IF;
END $$;
CREATE FUNCTION external_loan_review_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prior "LoanExternalPayoutReview"%ROWTYPE;
BEGIN
 PERFORM validate_external_loan_review_source(NEW);
 IF NEW.status<>'pending' OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."preparedBy" AND role='admin') THEN RAISE EXCEPTION 'Administrator pending proposal required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO prior FROM "LoanExternalPayoutReview" WHERE "loanId"=NEW."loanId" ORDER BY revision DESC LIMIT 1;
 IF FOUND THEN
  IF prior.status<>'rejected' OR NEW.revision<>prior.revision+1 THEN RAISE EXCEPTION 'Only rejected review may be replaced' USING ERRCODE='check_violation'; END IF;
 ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision must be one' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION protect_external_loan_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'External loan review history retained' USING ERRCODE='check_violation'; END IF;
 IF OLD.status<>'pending' OR NEW.status NOT IN ('reviewed','rejected') OR (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt']) OR NEW."reviewedBy"=OLD."preparedBy" OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent accountant decision required' USING ERRCODE='check_violation'; END IF;
 IF NEW.status='reviewed' THEN PERFORM validate_external_loan_review_source(NEW); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER external_loan_review_insert BEFORE INSERT ON "LoanExternalPayoutReview" FOR EACH ROW EXECUTE FUNCTION external_loan_review_insert();
CREATE TRIGGER external_loan_review_update_delete BEFORE UPDATE OR DELETE ON "LoanExternalPayoutReview" FOR EACH ROW EXECUTE FUNCTION protect_external_loan_review();
CREATE TRIGGER external_loan_review_truncate BEFORE TRUNCATE ON "LoanExternalPayoutReview" FOR EACH STATEMENT EXECUTE FUNCTION protect_external_loan_review();
