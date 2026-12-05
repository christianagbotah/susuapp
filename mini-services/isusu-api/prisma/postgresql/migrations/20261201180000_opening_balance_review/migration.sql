CREATE TABLE "OpeningBalanceReview" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "evidenceJson" TEXT NOT NULL,
    "evidenceHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "preparedBy" TEXT NOT NULL,
    "preparationNote" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OpeningBalanceReview_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OpeningBalanceReview_evidence_check" CHECK ("day" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])-01$' AND "evidenceHash" ~ '^[0-9a-f]{64}$' AND (("status"='draft' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR ("status" IN ('reviewed','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"preparedBy" AND "reviewedAt" IS NOT NULL AND "reviewNote" IS NOT NULL)))
);
CREATE UNIQUE INDEX "OpeningBalanceReview_requestId_key" ON "OpeningBalanceReview"("requestId");
CREATE INDEX "OpeningBalanceReview_day_status_idx" ON "OpeningBalanceReview"("day", "status");
CREATE UNIQUE INDEX opening_balance_one_current ON "OpeningBalanceReview"("day") WHERE status IN ('draft','reviewed');
