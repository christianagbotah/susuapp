-- CreateTable
CREATE TABLE "SusuCycleAuthorization" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "authorizedBy" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "authorizedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SusuCycleAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SusuCycleAuthorization_groupId_key" ON "SusuCycleAuthorization"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "SusuCycleAuthorization_draftId_key" ON "SusuCycleAuthorization"("draftId");

-- AddForeignKey
ALTER TABLE "SusuCycleAuthorization" ADD CONSTRAINT "SusuCycleAuthorization_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SusuGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SusuCycleAuthorization" ADD CONSTRAINT "SusuCycleAuthorization_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "SusuCycleDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

