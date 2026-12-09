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
