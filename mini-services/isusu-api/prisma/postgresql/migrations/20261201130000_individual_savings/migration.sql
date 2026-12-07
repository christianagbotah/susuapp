CREATE TABLE "IndividualSavingsReceipt" (
 "id" TEXT NOT NULL,
 "userId" TEXT NOT NULL,
 "requestId" TEXT NOT NULL,
 "direction" TEXT NOT NULL,
 "amountP" INTEGER NOT NULL,
 "mainBeforeP" INTEGER NOT NULL,
 "savingsBeforeP" INTEGER NOT NULL,
 "mainAfterP" INTEGER NOT NULL,
 "savingsAfterP" INTEGER NOT NULL,
 "reference" TEXT NOT NULL,
 "journalEntryNo" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "IndividualSavingsReceipt_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "IndividualSavingsReceipt_amount_check" CHECK ("amountP">0 AND "mainBeforeP">=0 AND "savingsBeforeP">=0 AND "mainAfterP">=0 AND "savingsAfterP">=0 AND ((direction='save' AND "mainBeforeP"::bigint-"mainAfterP"="amountP" AND "savingsAfterP"::bigint-"savingsBeforeP"="amountP") OR (direction='release' AND "mainAfterP"::bigint-"mainBeforeP"="amountP" AND "savingsBeforeP"::bigint-"savingsAfterP"="amountP")))
);
CREATE UNIQUE INDEX "IndividualSavingsReceipt_userId_requestId_key" ON "IndividualSavingsReceipt"("userId","requestId");
CREATE UNIQUE INDEX "IndividualSavingsReceipt_reference_key" ON "IndividualSavingsReceipt"("reference");
CREATE UNIQUE INDEX "IndividualSavingsReceipt_journalEntryNo_key" ON "IndividualSavingsReceipt"("journalEntryNo");
CREATE INDEX "IndividualSavingsReceipt_userId_createdAt_idx" ON "IndividualSavingsReceipt"("userId","createdAt");
CREATE FUNCTION retain_individual_savings_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Savings receipt is immutable' USING ERRCODE='check_violation'; END $$;
CREATE TRIGGER retain_individual_savings_receipt BEFORE UPDATE OR DELETE ON "IndividualSavingsReceipt" FOR EACH ROW EXECUTE FUNCTION retain_individual_savings_receipt();
