CREATE TABLE "CashCustodyEvidence" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "requestId" TEXT NOT NULL,
 "tellerId" TEXT NOT NULL,
 "branch" TEXT NOT NULL,
 "day" TEXT NOT NULL,
 "kind" TEXT NOT NULL,
 "sourceReference" TEXT NOT NULL,
 "observedP" INTEGER NOT NULL,
 "note" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending',
 "countedP" INTEGER,
 "varianceP" INTEGER,
 "reviewedBy" TEXT,
 "reviewedAt" TIMESTAMP(3),
 "reviewNote" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CashCustodyEvidence_check" CHECK ("day" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' AND "kind" IN ('drawer_opening_count','drawer_closing_count','vault_count','drawer_to_vault_handoff','vault_to_drawer_handoff') AND "sourceReference" ~ '^[-A-Z0-9_.]{3,100}$' AND "observedP">=0 AND ("kind" NOT IN ('drawer_to_vault_handoff','vault_to_drawer_handoff') OR "observedP">0) AND ((status='pending' AND "countedP" IS NULL AND "varianceP" IS NULL AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR (status IN ('matched','exception','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"tellerId" AND "reviewedAt" IS NOT NULL AND "reviewNote" IS NOT NULL AND ((status='rejected' AND "countedP" IS NULL AND "varianceP" IS NULL) OR (status IN ('matched','exception') AND "countedP" IS NOT NULL AND "countedP">=0 AND "varianceP" IS NOT NULL AND "varianceP"::bigint="countedP"::bigint-"observedP" AND ((status='matched' AND "varianceP"=0) OR (status='exception' AND "varianceP"<>0)))))))
);
CREATE UNIQUE INDEX "CashCustodyEvidence_tellerId_requestId_key" ON "CashCustodyEvidence"("tellerId","requestId");
CREATE UNIQUE INDEX "CashCustodyEvidence_branch_sourceReference_key" ON "CashCustodyEvidence"("branch","sourceReference");
CREATE INDEX "CashCustodyEvidence_branch_day_status_idx" ON "CashCustodyEvidence"("branch","day","status");
CREATE FUNCTION immutable_cash_custody_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Physical custody evidence retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'pending' THEN RAISE EXCEPTION 'Custody evidence must begin pending' USING ERRCODE='check_violation'; END IF; RETURN NEW; END IF;
 IF OLD.status<>'pending' OR NEW.status NOT IN ('matched','exception','rejected') OR (to_jsonb(NEW)-ARRAY['status','countedP','varianceP','reviewedBy','reviewedAt','reviewNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','countedP','varianceP','reviewedBy','reviewedAt','reviewNote']) THEN RAISE EXCEPTION 'Immutable physical custody evidence' USING ERRCODE='check_violation'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER immutable_cash_custody_evidence BEFORE INSERT OR UPDATE OR DELETE ON "CashCustodyEvidence" FOR EACH ROW EXECUTE FUNCTION immutable_cash_custody_evidence();
