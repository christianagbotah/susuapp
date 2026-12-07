-- AlterTable
ALTER TABLE "Tier3Scheme" ADD COLUMN     "recordedBy" TEXT;

-- CreateTable
CREATE TABLE "Tier3SchemeReview" (
    "id" TEXT NOT NULL,
    "schemeId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "reviewedBy" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tier3SchemeReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tier3ElectionReview" (
    "id" TEXT NOT NULL,
    "electionId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "reviewedBy" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "basicP" INTEGER,
    "capP" INTEGER,

    CONSTRAINT "Tier3ElectionReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tier3SchemeReview_schemeId_key" ON "Tier3SchemeReview"("schemeId");

-- CreateIndex
CREATE UNIQUE INDEX "Tier3ElectionReview_electionId_key" ON "Tier3ElectionReview"("electionId");

-- AddForeignKey
ALTER TABLE "Tier3SchemeReview" ADD CONSTRAINT "Tier3SchemeReview_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Tier3Scheme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tier3ElectionReview" ADD CONSTRAINT "Tier3ElectionReview_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Tier3Election"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

