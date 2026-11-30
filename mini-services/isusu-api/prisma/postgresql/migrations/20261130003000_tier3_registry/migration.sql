-- CreateTable
CREATE TABLE "Tier3Scheme" (
    "id" TEXT NOT NULL,
    "trusteeName" TEXT NOT NULL,
    "schemeName" TEXT NOT NULL,
    "schemeReference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tier3Scheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tier3Election" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "schemeId" TEXT,
    "memberReference" TEXT,
    "effectiveMonth" TEXT NOT NULL,
    "employeeP" INTEGER NOT NULL,
    "employerP" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tier3Election_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tier3Scheme_schemeReference_key" ON "Tier3Scheme"("schemeReference");

-- CreateIndex
CREATE INDEX "Tier3Election_schemeId_memberReference_idx" ON "Tier3Election"("schemeId", "memberReference");

-- CreateIndex
CREATE UNIQUE INDEX "Tier3Election_staffId_effectiveMonth_key" ON "Tier3Election"("staffId", "effectiveMonth");

-- AddForeignKey
ALTER TABLE "Tier3Election" ADD CONSTRAINT "Tier3Election_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PayrollStaff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tier3Election" ADD CONSTRAINT "Tier3Election_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Tier3Scheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

