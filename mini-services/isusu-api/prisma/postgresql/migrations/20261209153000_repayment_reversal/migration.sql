CREATE TABLE "LoanRepaymentReversal" (
 id TEXT PRIMARY KEY, "loanId" TEXT NOT NULL, "receiptId" TEXT NOT NULL UNIQUE, "reviewId" TEXT NOT NULL UNIQUE,
 "postedBy" TEXT NOT NULL, "postedAt" TIMESTAMP(3) NOT NULL, "journalEntryNo" TEXT NOT NULL UNIQUE, "transactionRef" TEXT NOT NULL UNIQUE,
 "balanceBeforeP" INTEGER NOT NULL CHECK("balanceBeforeP">=0), "balanceAfterP" INTEGER NOT NULL CHECK("balanceAfterP">=0),
 "amountP" INTEGER NOT NULL CHECK("amountP">0), "principalP" INTEGER NOT NULL CHECK("principalP">=0), "interestP" INTEGER NOT NULL CHECK("interestP">=0),
 "paidBeforeP" INTEGER NOT NULL CHECK("paidBeforeP">=0), "paidAfterP" INTEGER NOT NULL CHECK("paidAfterP">=0),
 "remainingBeforeP" INTEGER NOT NULL CHECK("remainingBeforeP">=0), "remainingAfterP" INTEGER NOT NULL CHECK("remainingAfterP">0),
 CHECK("principalP"::bigint+"interestP"="amountP" AND "balanceAfterP"::bigint-"balanceBeforeP"="amountP" AND "paidBeforeP"::bigint-"paidAfterP"="amountP" AND "remainingAfterP"::bigint-"remainingBeforeP"="amountP")
);
CREATE INDEX "LoanRepaymentReversal_loanId_postedAt_idx" ON "LoanRepaymentReversal"("loanId","postedAt");
CREATE FUNCTION protect_loan_repayment_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE l "Loan"%ROWTYPE; r "LoanRepayment"%ROWTYPE; v "LoanRepaymentCorrectionReview"%ROWTYPE; j "JournalEntry"%ROWTYPE; o "JournalEntry"%ROWTYPE;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Repayment reversal history retained' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO l FROM "Loan" WHERE id=NEW."loanId" FOR UPDATE;
 IF NOT FOUND OR l.status<>'active' OR l."totalPaidP"<>NEW."paidAfterP" OR l."remainingBalanceP"<>NEW."remainingAfterP" THEN RAISE EXCEPTION 'Restored loan required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO r FROM "LoanRepayment" WHERE id=NEW."receiptId";
 IF NOT FOUND OR r."loanId"<>l.id OR r."amountP"<>NEW."amountP" OR r."principalP"<>NEW."principalP" OR r."interestP"<>NEW."interestP" OR r."remainingP"<>NEW."remainingBeforeP" OR r."createdAt">=NEW."postedAt" OR EXISTS(SELECT 1 FROM "LoanRepayment" p WHERE p."loanId"=l.id AND p."remainingP"<r."remainingP" AND NOT EXISTS(SELECT 1 FROM "LoanRepaymentReversal" x WHERE x."receiptId"=p.id)) THEN RAISE EXCEPTION 'Latest exact receipt required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO v FROM "LoanRepaymentCorrectionReview" WHERE id=NEW."reviewId";
 IF NOT FOUND OR v."loanId"<>l.id OR v."receiptId"<>r.id OR v.status<>'reviewed' OR v."reviewedBy" IS DISTINCT FROM NEW."postedBy" OR v."preparedBy"=NEW."postedBy" OR v."reviewedAt">NEW."postedAt" OR v."amountP"<>NEW."amountP" OR v."principalP"<>NEW."principalP" OR v."interestP"<>NEW."interestP" OR v."paidP"<>NEW."paidBeforeP" OR v."restoredPaidP"<>NEW."paidAfterP" OR v."remainingP"<>NEW."remainingBeforeP" OR v."restoredRemainingP"<>NEW."remainingAfterP" OR l."nextPaymentDate" IS DISTINCT FROM v."restoredNextDueDate" OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."postedBy" AND role='accountant') THEN RAISE EXCEPTION 'Exact independent review required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO o FROM "JournalEntry" WHERE "entryNo"=r."journalEntryNo";
 IF NOT FOUND OR o.source IS DISTINCT FROM 'loan_repayment' OR o."postedByUserId" IS DISTINCT FROM l."applicantId" THEN RAISE EXCEPTION 'Original repayment journal required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=NEW."journalEntryNo";
 IF NOT FOUND OR j.source IS DISTINCT FROM 'reversal:'||o."entryNo" OR j."entryNo" IS DISTINCT FROM 'JV-R-'||o."entryNo" OR j."postedByUserId" IS DISTINCT FROM NEW."postedBy" OR j.date<o.date OR NEW."transactionRef" IS DISTINCT FROM 'REV-'||r.reference OR EXISTS((SELECT account,"debitP","creditP",memo FROM "JournalLine" WHERE "entryId"=j.id EXCEPT ALL SELECT account,"creditP","debitP",memo FROM "JournalLine" WHERE "entryId"=o.id) UNION ALL (SELECT account,"creditP","debitP",memo FROM "JournalLine" WHERE "entryId"=o.id EXCEPT ALL SELECT account,"debitP","creditP",memo FROM "JournalLine" WHERE "entryId"=j.id)) OR NOT EXISTS(SELECT 1 FROM "Txn" WHERE reference=NEW."transactionRef" AND "userId"=l."applicantId" AND type='loan_repayment_reversal' AND "amountP"=NEW."amountP" AND "balanceAfterP"=NEW."balanceAfterP" AND currency='GHS' AND status='completed') THEN RAISE EXCEPTION 'Exact reversal posting required' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER loan_repayment_reversal_guard BEFORE INSERT OR UPDATE OR DELETE ON "LoanRepaymentReversal" FOR EACH ROW EXECUTE FUNCTION protect_loan_repayment_reversal();
CREATE TRIGGER loan_repayment_reversal_no_truncate BEFORE TRUNCATE ON "LoanRepaymentReversal" FOR EACH STATEMENT EXECUTE FUNCTION protect_loan_repayment_reversal();

CREATE OR REPLACE FUNCTION protect_repayment_correction_review() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
 IF NOT FOUND OR r."loanId"<>l.id OR r.reference<>NEW.reference OR r."amountP"<>NEW."amountP" OR r."principalP"<>NEW."principalP" OR r."interestP"<>NEW."interestP" OR r."remainingP"<>NEW."remainingP" OR EXISTS(SELECT 1 FROM "LoanRepayment" WHERE "loanId"=l.id AND "remainingP"<r."remainingP" AND NOT EXISTS(SELECT 1 FROM "LoanRepaymentReversal" x WHERE x."receiptId"="LoanRepayment".id)) OR (SELECT count(*) FROM "LoanRepayment" WHERE "loanId"=l.id AND "remainingP"=r."remainingP" AND NOT EXISTS(SELECT 1 FROM "LoanRepaymentReversal" x WHERE x."receiptId"="LoanRepayment".id))<>1 OR EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||r."journalEntryNo") THEN RAISE EXCEPTION 'Exact latest unreversed receipt required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT * INTO prior FROM "LoanRepaymentCorrectionReview" WHERE "loanId"=l.id ORDER BY revision DESC LIMIT 1;
  IF FOUND THEN IF prior.status='pending' OR NEW.revision<>prior.revision+1 OR (prior.status='reviewed' AND prior."sourceHash"=NEW."sourceHash") THEN RAISE EXCEPTION 'Prior evidence must be resolved or changed' USING ERRCODE='check_violation'; END IF;
  ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION protect_loan_resolution_review() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
 SELECT coalesce(sum("principalP"),0),coalesce(sum("interestP"),0),coalesce(sum("amountP"),0) INTO pp,ip,paid FROM "LoanRepayment" WHERE "loanId"=l.id AND NOT EXISTS(SELECT 1 FROM "LoanRepaymentReversal" x WHERE x."receiptId"="LoanRepayment".id);
 IF (q->>'principalP')::bigint-pp IS DISTINCT FROM NEW."principalP"::bigint OR (q->>'interestP')::bigint-ip IS DISTINCT FROM NEW."interestP"::bigint OR paid IS DISTINCT FROM NEW."totalPaidP"::bigint THEN RAISE EXCEPTION 'Current repayment totals required' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT * INTO prior FROM "LoanResolutionReview" WHERE "loanId"=l.id ORDER BY revision DESC LIMIT 1;
  IF FOUND THEN IF prior.status='pending' OR NEW.revision<>prior.revision+1 OR (prior.status='reviewed' AND prior."sourceHash"=NEW."sourceHash") THEN RAISE EXCEPTION 'Prior review must be resolved; unchanged reviewed source cannot repeat' USING ERRCODE='check_violation'; END IF;
  ELSIF NEW.revision<>1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION retain_reversed_repayment_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE affected text[]:=ARRAY[]::text[];
BEGIN
 IF TG_OP='TRUNCATE' THEN
  IF EXISTS(SELECT 1 FROM "LoanRepaymentReversal") THEN RAISE EXCEPTION 'Reversal evidence retained' USING ERRCODE='check_violation'; END IF;
  RETURN NULL;
 END IF;
 IF TG_TABLE_NAME='LoanRepayment' THEN
  IF EXISTS(SELECT 1 FROM "LoanRepaymentReversal" WHERE "receiptId"=OLD.id) THEN RAISE EXCEPTION 'Original repayment retained' USING ERRCODE='check_violation'; END IF;
 ELSIF TG_TABLE_NAME='JournalEntry' THEN
  IF TG_OP<>'INSERT' THEN affected=array_append(affected,OLD."entryNo"); END IF;
  IF TG_OP<>'DELETE' THEN affected=array_append(affected,NEW."entryNo"); END IF;
  IF TG_OP<>'DELETE' AND NEW.source LIKE 'reversal:%' THEN affected=array_append(affected,substring(NEW.source from 10)); END IF;
 ELSIF TG_TABLE_NAME='JournalLine' THEN
  IF TG_OP<>'INSERT' THEN affected=affected||ARRAY(SELECT "entryNo" FROM "JournalEntry" WHERE id=OLD."entryId"); END IF;
  IF TG_OP<>'DELETE' THEN affected=affected||ARRAY(SELECT "entryNo" FROM "JournalEntry" WHERE id=NEW."entryId"); END IF;
 ELSE
  IF TG_OP<>'INSERT' THEN affected=array_append(affected,OLD.reference); END IF;
  IF TG_OP<>'DELETE' THEN affected=array_append(affected,NEW.reference); END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM "LoanRepaymentReversal" c JOIN "LoanRepayment" r ON r.id=c."receiptId" WHERE (CASE WHEN TG_TABLE_NAME='Txn' THEN r.reference ELSE r."journalEntryNo" END)=ANY(affected) OR (CASE WHEN TG_TABLE_NAME='Txn' THEN c."transactionRef" ELSE c."journalEntryNo" END)=ANY(affected)) THEN RAISE EXCEPTION 'Linked repayment reversal postings retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER repayment_reversal_protect_receipt BEFORE UPDATE OR DELETE ON "LoanRepayment" FOR EACH ROW EXECUTE FUNCTION retain_reversed_repayment_evidence();
CREATE TRIGGER repayment_reversal_protect_entry BEFORE INSERT OR UPDATE OR DELETE ON "JournalEntry" FOR EACH ROW EXECUTE FUNCTION retain_reversed_repayment_evidence();
CREATE TRIGGER repayment_reversal_protect_line BEFORE INSERT OR UPDATE OR DELETE ON "JournalLine" FOR EACH ROW EXECUTE FUNCTION retain_reversed_repayment_evidence();
CREATE TRIGGER repayment_reversal_protect_txn BEFORE UPDATE OR DELETE ON "Txn" FOR EACH ROW EXECUTE FUNCTION retain_reversed_repayment_evidence();
CREATE TRIGGER repayment_reversal_receipt_truncate BEFORE TRUNCATE ON "LoanRepayment" FOR EACH STATEMENT EXECUTE FUNCTION retain_reversed_repayment_evidence();
CREATE TRIGGER repayment_reversal_entry_truncate BEFORE TRUNCATE ON "JournalEntry" FOR EACH STATEMENT EXECUTE FUNCTION retain_reversed_repayment_evidence();
CREATE TRIGGER repayment_reversal_line_truncate BEFORE TRUNCATE ON "JournalLine" FOR EACH STATEMENT EXECUTE FUNCTION retain_reversed_repayment_evidence();
CREATE TRIGGER repayment_reversal_txn_truncate BEFORE TRUNCATE ON "Txn" FOR EACH STATEMENT EXECUTE FUNCTION retain_reversed_repayment_evidence();
