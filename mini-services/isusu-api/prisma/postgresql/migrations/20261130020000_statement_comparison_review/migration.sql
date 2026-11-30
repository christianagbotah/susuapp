-- CreateTable
CREATE TABLE "StatementComparisonReview" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "sourceLabel" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "evidenceJson" TEXT NOT NULL,
    "evidenceHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "preparedBy" TEXT NOT NULL,
    "preparationNote" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatementComparisonReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StatementComparisonReview_requestId_key" ON "StatementComparisonReview"("requestId");

-- CreateIndex
CREATE INDEX "StatementComparisonReview_period_createdAt_idx" ON "StatementComparisonReview"("period", "createdAt");

