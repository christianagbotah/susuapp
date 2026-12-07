-- CreateTable
CREATE TABLE "SusuPayoutReceipt" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "beneficiaryId" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "transactionRef" TEXT NOT NULL,
    "journalEntryNo" TEXT NOT NULL,
    "authorizedBy" TEXT NOT NULL,
    "authorizationNote" TEXT NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SusuPayoutReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SusuPayoutReceipt_draftId_key" ON "SusuPayoutReceipt"("draftId");

-- CreateIndex
CREATE UNIQUE INDEX "SusuPayoutReceipt_transactionRef_key" ON "SusuPayoutReceipt"("transactionRef");

-- CreateIndex
CREATE UNIQUE INDEX "SusuPayoutReceipt_journalEntryNo_key" ON "SusuPayoutReceipt"("journalEntryNo");

-- CreateIndex
CREATE UNIQUE INDEX "SusuPayoutReceipt_groupId_round_key" ON "SusuPayoutReceipt"("groupId", "round");

-- AddForeignKey
ALTER TABLE "SusuPayoutReceipt" ADD CONSTRAINT "SusuPayoutReceipt_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "SusuPayoutDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SusuPayoutReceipt" ADD CONSTRAINT "SusuPayoutReceipt_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SusuGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

