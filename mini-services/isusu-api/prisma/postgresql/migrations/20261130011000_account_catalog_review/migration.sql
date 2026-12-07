-- CreateTable
CREATE TABLE "AccountCatalogReview" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "supersedesId" TEXT,
    "snapshotJson" TEXT NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "preparedBy" TEXT NOT NULL,
    "preparationNote" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountCatalogReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountCatalogReview_supersedesId_key" ON "AccountCatalogReview"("supersedesId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountCatalogReview_version_revision_key" ON "AccountCatalogReview"("version", "revision");

