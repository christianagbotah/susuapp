CREATE TABLE "CashIntakeReconciliation" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "tellerId" TEXT NOT NULL,
 "branch" TEXT NOT NULL,
 "day" TEXT NOT NULL,
 "snapshotHash" TEXT NOT NULL,
 "revision" INTEGER NOT NULL,
 "receiptCount" INTEGER NOT NULL,
 "expectedP" INTEGER NOT NULL,
 "countedP" INTEGER NOT NULL,
 "varianceP" INTEGER NOT NULL,
 "note" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending',
 "reviewedBy" TEXT,
 "reviewedAt" TIMESTAMP(3),
 "reviewNote" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CashIntakeReconciliation_evidence_check" CHECK ("day" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' AND "snapshotHash" ~ '^[a-f0-9]{64}$' AND "revision">0 AND "receiptCount">0 AND "expectedP">0 AND "countedP">=0 AND "varianceP"::bigint="countedP"::bigint-"expectedP" AND ((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR (status IN ('matched','exception','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"tellerId" AND "reviewedAt" IS NOT NULL AND "reviewNote" IS NOT NULL AND (status='rejected' OR (status='matched' AND "varianceP"=0) OR (status='exception' AND "varianceP"<>0)))))
);
CREATE UNIQUE INDEX "CashIntakeReconciliation_tellerId_day_snapshotHash_revision_key" ON "CashIntakeReconciliation"("tellerId","day","snapshotHash","revision");
CREATE INDEX "CashIntakeReconciliation_branch_day_status_idx" ON "CashIntakeReconciliation"("branch","day","status");
CREATE FUNCTION retain_cash_intake_reconciliation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Intake reconciliation retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'pending' THEN RAISE EXCEPTION 'Intake reconciliation must begin pending' USING ERRCODE='check_violation'; END IF; RETURN NEW; END IF;
 IF OLD.status<>'pending' OR NEW.status NOT IN ('matched','exception','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) THEN RAISE EXCEPTION 'Immutable intake reconciliation' USING ERRCODE='check_violation'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER retain_cash_intake_reconciliation BEFORE INSERT OR UPDATE OR DELETE ON "CashIntakeReconciliation" FOR EACH ROW EXECUTE FUNCTION retain_cash_intake_reconciliation();
