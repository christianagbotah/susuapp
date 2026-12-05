CREATE TABLE "PayrollAccrualPosting" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "period" TEXT NOT NULL,
 "revision" INTEGER NOT NULL,
 "runId" TEXT NOT NULL,
 "catalogReviewId" TEXT NOT NULL,
 "snapshotHash" TEXT NOT NULL,
 "totalP" INTEGER NOT NULL,
 "preparedBy" TEXT NOT NULL,
 "note" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending',
 "reviewedBy" TEXT,
 "reviewedAt" TIMESTAMP(3),
 "reviewNote" TEXT,
 "journalEntryNo" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "PayrollAccrualPosting_evidence_check" CHECK ("period" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' AND "revision">0 AND "totalP">0 AND "snapshotHash" ~ '^[a-f0-9]{64}$' AND ((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL AND "journalEntryNo" IS NULL) OR (status IN ('posted','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewNote" IS NOT NULL AND ((status='posted' AND "journalEntryNo" IS NOT NULL) OR (status='rejected' AND "journalEntryNo" IS NULL)))))
);
CREATE UNIQUE INDEX "PayrollAccrualPosting_period_revision_key" ON "PayrollAccrualPosting"("period","revision");
CREATE UNIQUE INDEX "PayrollAccrualPosting_journalEntryNo_key" ON "PayrollAccrualPosting"("journalEntryNo");
CREATE INDEX "PayrollAccrualPosting_runId_idx" ON "PayrollAccrualPosting"("runId");
CREATE UNIQUE INDEX payroll_one_active_accrual_per_period ON "PayrollAccrualPosting"("period") WHERE status IN ('pending','posted');
CREATE FUNCTION retain_payroll_accrual_posting() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Payroll accrual evidence retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'pending' THEN RAISE EXCEPTION 'Payroll accrual must start pending' USING ERRCODE='check_violation'; END IF; RETURN NEW; END IF;
 IF OLD.status<>'pending' OR NEW.status NOT IN ('posted','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','journalEntryNo']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote','journalEntryNo']) THEN RAISE EXCEPTION 'Immutable payroll accrual evidence' USING ERRCODE='check_violation'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER retain_payroll_accrual_posting BEFORE INSERT OR UPDATE OR DELETE ON "PayrollAccrualPosting" FOR EACH ROW EXECUTE FUNCTION retain_payroll_accrual_posting();
