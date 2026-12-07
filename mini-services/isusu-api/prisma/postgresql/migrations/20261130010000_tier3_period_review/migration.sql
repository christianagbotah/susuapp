-- CreateTable
CREATE TABLE "Tier3PeriodReview" (
    "id" TEXT NOT NULL,
    "electionId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "reviewedBy" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "basicP" INTEGER NOT NULL,
    "capP" INTEGER NOT NULL,

    CONSTRAINT "Tier3PeriodReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tier3PeriodReview_electionId_period_key" ON "Tier3PeriodReview"("electionId", "period");

-- AddForeignKey
ALTER TABLE "Tier3PeriodReview" ADD CONSTRAINT "Tier3PeriodReview_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Tier3Election"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

