-- CreateTable
CREATE TABLE "SusuPayoutDraft" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "supersedesId" TEXT,
    "beneficiaryId" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "evidenceJson" TEXT NOT NULL,
    "evidenceHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "preparedBy" TEXT NOT NULL,
    "preparationNote" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SusuPayoutDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SusuPayoutDraft_supersedesId_key" ON "SusuPayoutDraft"("supersedesId");

-- CreateIndex
CREATE UNIQUE INDEX "SusuPayoutDraft_groupId_round_revision_key" ON "SusuPayoutDraft"("groupId", "round", "revision");

-- AddForeignKey
ALTER TABLE "SusuPayoutDraft" ADD CONSTRAINT "SusuPayoutDraft_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SusuGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SusuPayoutDraft" ADD CONSTRAINT "SusuPayoutDraft_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "SusuCycleAuthorization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

