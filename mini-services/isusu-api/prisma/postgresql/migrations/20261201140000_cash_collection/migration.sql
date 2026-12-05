CREATE TABLE "CashCollection" (
 "id" TEXT NOT NULL,
 "requestId" TEXT NOT NULL,
 "reference" TEXT NOT NULL,
 "branch" TEXT NOT NULL,
 "agentId" TEXT NOT NULL,
 "customerId" TEXT NOT NULL,
 "customerName" TEXT NOT NULL,
 "amountP" INTEGER NOT NULL,
 "state" TEXT NOT NULL DEFAULT 'pending',
 "reviewedBy" TEXT,
 "reviewedAt" TIMESTAMP(3),
 "countedP" INTEGER,
 "reviewNote" TEXT,
 "journalEntryNo" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CashCollection_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "CashCollection_evidence_check" CHECK ("amountP">0 AND "agentId"<>"customerId" AND ((state='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "countedP" IS NULL AND "reviewNote" IS NULL AND "journalEntryNo" IS NULL) OR (state IN ('accepted','exception') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"agentId" AND "reviewedAt" IS NOT NULL AND "countedP" IS NOT NULL AND "countedP">=0 AND "reviewNote" IS NOT NULL AND ((state='accepted' AND "countedP"="amountP" AND "journalEntryNo" IS NOT NULL) OR (state='exception' AND "journalEntryNo" IS NULL)))))
);
CREATE UNIQUE INDEX "CashCollection_reference_key" ON "CashCollection"("reference");
CREATE UNIQUE INDEX "CashCollection_journalEntryNo_key" ON "CashCollection"("journalEntryNo");
CREATE UNIQUE INDEX "CashCollection_agentId_requestId_key" ON "CashCollection"("agentId","requestId");
CREATE INDEX "CashCollection_branch_state_createdAt_idx" ON "CashCollection"("branch","state","createdAt");
CREATE INDEX "CashCollection_customerId_createdAt_idx" ON "CashCollection"("customerId","createdAt");
CREATE FUNCTION retain_cash_collection() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Collection evidence retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.state<>'pending' THEN RAISE EXCEPTION 'Collection must begin pending' USING ERRCODE='check_violation'; END IF; RETURN NEW; END IF;
 IF OLD.state<>'pending' OR NEW.state NOT IN ('accepted','exception') OR (to_jsonb(NEW)-ARRAY['state','reviewedBy','reviewedAt','countedP','reviewNote','journalEntryNo']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','reviewedBy','reviewedAt','countedP','reviewNote','journalEntryNo']) THEN RAISE EXCEPTION 'Immutable collection evidence' USING ERRCODE='check_violation'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER retain_cash_collection BEFORE INSERT OR UPDATE OR DELETE ON "CashCollection" FOR EACH ROW EXECUTE FUNCTION retain_cash_collection();
