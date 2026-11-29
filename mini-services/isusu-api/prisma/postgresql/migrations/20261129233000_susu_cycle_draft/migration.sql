-- CreateTable
CREATE TABLE "SusuCycleDraft" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "supersedesId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "preparedBy" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "correctionReason" TEXT,
    "snapshotJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SusuCycleDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SusuCycleDraft_supersedesId_key" ON "SusuCycleDraft"("supersedesId");

-- CreateIndex
CREATE UNIQUE INDEX "SusuCycleDraft_groupId_revision_key" ON "SusuCycleDraft"("groupId", "revision");

-- AddForeignKey
ALTER TABLE "SusuCycleDraft" ADD CONSTRAINT "SusuCycleDraft_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SusuGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

