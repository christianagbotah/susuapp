-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "kycLevel" TEXT NOT NULL DEFAULT 'basic',
    "memberSince" TEXT NOT NULL,
    "location" TEXT,
    "branch" TEXT,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wallet" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "balanceP" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'GHS',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "provider" TEXT,
    "accountRef" TEXT,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Txn" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GHS',
    "status" TEXT NOT NULL DEFAULT 'completed',
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "description" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "balanceAfterP" INTEGER NOT NULL,
    "counterpartName" TEXT,

    CONSTRAINT "Txn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SusuGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "contributionFrequency" TEXT NOT NULL,
    "contributionAmountP" INTEGER NOT NULL,
    "memberCount" INTEGER NOT NULL,
    "currentRound" INTEGER NOT NULL,
    "totalRounds" INTEGER NOT NULL,
    "nextPayoutDate" TEXT,
    "myRole" TEXT NOT NULL DEFAULT 'member',
    "status" TEXT NOT NULL DEFAULT 'active',

    CONSTRAINT "SusuGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SusuMembership" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "status" TEXT NOT NULL DEFAULT 'active',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SusuMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contribution" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "groupName" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "memberName" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'paid',
    "collectedByName" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "requestId" TEXT,
    "periodKey" TEXT,
    "transactionRef" TEXT,
    "journalEntryNo" TEXT,

    CONSTRAINT "Contribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "applicantName" TEXT NOT NULL,
    "applicantPhone" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "interestRate" DOUBLE PRECISION NOT NULL,
    "term" INTEGER NOT NULL,
    "termUnit" TEXT NOT NULL DEFAULT 'months',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "monthlyPaymentP" INTEGER NOT NULL,
    "remainingBalanceP" INTEGER NOT NULL,
    "totalPaidP" INTEGER NOT NULL DEFAULT 0,
    "nextPaymentDate" TEXT,
    "startDate" TEXT,
    "endDate" TEXT,
    "purpose" TEXT NOT NULL,
    "creditScore" INTEGER NOT NULL DEFAULT 0,
    "branch" TEXT,
    "disbursementMethod" TEXT NOT NULL DEFAULT 'momo',
    "rejectionReason" TEXT,
    "reviewedBy" TEXT,
    "reviewDate" TEXT,
    "quoteJson" TEXT,
    "disbursedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanApplication" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "applicantName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "tenorMonths" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'new',
    "submittedDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branch" TEXT,
    "dailyRate" DOUBLE PRECISION,
    "officerName" TEXT,

    CONSTRAINT "LoanApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanAppraisal" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "character" INTEGER NOT NULL DEFAULT 3,
    "capacity" INTEGER NOT NULL DEFAULT 3,
    "capital" INTEGER NOT NULL DEFAULT 3,
    "collateral" INTEGER NOT NULL DEFAULT 3,
    "conditions" INTEGER NOT NULL DEFAULT 3,
    "fieldVisitDate" TEXT,
    "businessLocation" TEXT,
    "notes" TEXT,
    "recommendation" TEXT NOT NULL DEFAULT 'approve',
    "recommendedAmountP" INTEGER,
    "officerName" TEXT NOT NULL,
    "aiRationale" TEXT,
    "aiFlags" TEXT,
    "aiAssistedAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoanAppraisal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanApprovalRequest" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "applicantName" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "tenorMonths" INTEGER NOT NULL,
    "interestRate" DOUBLE PRECISION NOT NULL,
    "officerRecommendation" TEXT NOT NULL,
    "officerName" TEXT NOT NULL,
    "appraisalScore" INTEGER NOT NULL,
    "creditGrade" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_bm',
    "requestDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purpose" TEXT NOT NULL,
    "monthlyDeductionP" INTEGER NOT NULL,

    CONSTRAINT "LoanApprovalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL,
    "entryNo" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memo" TEXT NOT NULL,
    "postedBy" TEXT NOT NULL,
    "source" TEXT,
    "postedByUserId" TEXT,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalLine" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "debitP" INTEGER NOT NULL DEFAULT 0,
    "creditP" INTEGER NOT NULL DEFAULT 0,
    "memo" TEXT,

    CONSTRAINT "JournalLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanProduct" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "minAmountP" INTEGER NOT NULL,
    "maxAmountP" INTEGER NOT NULL,
    "interestRate" DOUBLE PRECISION NOT NULL,
    "minTerm" INTEGER NOT NULL,
    "maxTerm" INTEGER NOT NULL,
    "termUnit" TEXT NOT NULL DEFAULT 'months',
    "processingFeePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "autoApprove" BOOLEAN NOT NULL DEFAULT false,
    "repaymentFrequency" TEXT NOT NULL DEFAULT 'monthly',
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LoanProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'info',
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "category" TEXT NOT NULL,

    CONSTRAINT "ApiNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanRepayment" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "amountP" INTEGER NOT NULL,
    "principalP" INTEGER NOT NULL,
    "interestP" INTEGER NOT NULL,
    "remainingP" INTEGER NOT NULL,
    "balanceAfterP" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "journalEntryNo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoanRepayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollStaff" (
    "id" TEXT NOT NULL,
    "staffCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tier2Provider" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "schemeName" TEXT NOT NULL,
    "schemeReference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tier2Provider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tier2Membership" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "effectiveMonth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tier2Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollSalaryVersion" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "effectiveMonth" TEXT NOT NULL,
    "basicP" INTEGER NOT NULL,
    "housingP" INTEGER NOT NULL DEFAULT 0,
    "transportP" INTEGER NOT NULL DEFAULT 0,
    "otherCashP" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollSalaryVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollDraftRun" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "policyId" TEXT NOT NULL,
    "preparedBy" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "snapshotJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollDraftRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollEligibilityVersion" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "effectiveMonth" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollEligibilityVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollStatutoryIdentityVersion" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "effectiveMonth" TEXT NOT NULL,
    "ssnitNumber" TEXT NOT NULL,
    "taxpayerReference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollStatutoryIdentityVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollDraftCorrection" (
    "id" TEXT NOT NULL,
    "rootId" TEXT NOT NULL,
    "supersedesId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "policyId" TEXT NOT NULL,
    "preparedBy" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "correctionReason" TEXT NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollDraftCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollSalaryAmendment" (
    "id" TEXT NOT NULL,
    "salaryVersionId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "basicP" INTEGER NOT NULL,
    "housingP" INTEGER NOT NULL,
    "transportP" INTEGER NOT NULL,
    "otherCashP" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollSalaryAmendment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE INDEX "Wallet_userId_idx" ON "Wallet"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Txn_reference_key" ON "Txn"("reference");

-- CreateIndex
CREATE INDEX "Txn_userId_date_idx" ON "Txn"("userId", "date");

-- CreateIndex
CREATE INDEX "SusuMembership_userId_status_idx" ON "SusuMembership"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SusuMembership_groupId_userId_key" ON "SusuMembership"("groupId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_transactionRef_key" ON "Contribution"("transactionRef");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_journalEntryNo_key" ON "Contribution"("journalEntryNo");

-- CreateIndex
CREATE INDEX "Contribution_memberId_idx" ON "Contribution"("memberId");

-- CreateIndex
CREATE INDEX "Contribution_groupId_idx" ON "Contribution"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_groupId_memberId_requestId_key" ON "Contribution"("groupId", "memberId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_groupId_memberId_round_periodKey_key" ON "Contribution"("groupId", "memberId", "round", "periodKey");

-- CreateIndex
CREATE INDEX "Loan_applicantId_idx" ON "Loan"("applicantId");

-- CreateIndex
CREATE INDEX "Loan_status_idx" ON "Loan"("status");

-- CreateIndex
CREATE UNIQUE INDEX "LoanApplication_loanId_key" ON "LoanApplication"("loanId");

-- CreateIndex
CREATE INDEX "LoanApplication_stage_idx" ON "LoanApplication"("stage");

-- CreateIndex
CREATE UNIQUE INDEX "LoanApprovalRequest_applicationId_key" ON "LoanApprovalRequest"("applicationId");

-- CreateIndex
CREATE INDEX "LoanApprovalRequest_status_idx" ON "LoanApprovalRequest"("status");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_entryNo_key" ON "JournalEntry"("entryNo");

-- CreateIndex
CREATE INDEX "JournalEntry_date_idx" ON "JournalEntry"("date");

-- CreateIndex
CREATE INDEX "JournalLine_entryId_idx" ON "JournalLine"("entryId");

-- CreateIndex
CREATE INDEX "JournalLine_account_idx" ON "JournalLine"("account");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LoanProduct_code_key" ON "LoanProduct"("code");

-- CreateIndex
CREATE INDEX "ApiNotification_userId_idx" ON "ApiNotification"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "LoanRepayment_reference_key" ON "LoanRepayment"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "LoanRepayment_journalEntryNo_key" ON "LoanRepayment"("journalEntryNo");

-- CreateIndex
CREATE UNIQUE INDEX "LoanRepayment_loanId_requestId_key" ON "LoanRepayment"("loanId", "requestId");

-- CreateIndex
CREATE INDEX "AuthSession_userId_expiresAt_idx" ON "AuthSession"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollStaff_staffCode_key" ON "PayrollStaff"("staffCode");

-- CreateIndex
CREATE UNIQUE INDEX "Tier2Provider_schemeReference_key" ON "Tier2Provider"("schemeReference");

-- CreateIndex
CREATE INDEX "Tier2Membership_staffId_effectiveMonth_idx" ON "Tier2Membership"("staffId", "effectiveMonth");

-- CreateIndex
CREATE UNIQUE INDEX "Tier2Membership_staffId_effectiveMonth_key" ON "Tier2Membership"("staffId", "effectiveMonth");

-- CreateIndex
CREATE UNIQUE INDEX "Tier2Membership_providerId_memberId_key" ON "Tier2Membership"("providerId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollSalaryVersion_staffId_effectiveMonth_key" ON "PayrollSalaryVersion"("staffId", "effectiveMonth");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollDraftRun_period_key" ON "PayrollDraftRun"("period");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollEligibilityVersion_staffId_effectiveMonth_key" ON "PayrollEligibilityVersion"("staffId", "effectiveMonth");

-- CreateIndex
CREATE INDEX "PayrollStatutoryIdentityVersion_ssnitNumber_idx" ON "PayrollStatutoryIdentityVersion"("ssnitNumber");

-- CreateIndex
CREATE INDEX "PayrollStatutoryIdentityVersion_taxpayerReference_idx" ON "PayrollStatutoryIdentityVersion"("taxpayerReference");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollStatutoryIdentityVersion_staffId_effectiveMonth_key" ON "PayrollStatutoryIdentityVersion"("staffId", "effectiveMonth");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollDraftCorrection_supersedesId_key" ON "PayrollDraftCorrection"("supersedesId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollDraftCorrection_rootId_revision_key" ON "PayrollDraftCorrection"("rootId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollSalaryAmendment_salaryVersionId_revision_key" ON "PayrollSalaryAmendment"("salaryVersionId", "revision");

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Txn" ADD CONSTRAINT "Txn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SusuMembership" ADD CONSTRAINT "SusuMembership_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SusuGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SusuMembership" ADD CONSTRAINT "SusuMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanAppraisal" ADD CONSTRAINT "LoanAppraisal_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "LoanApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanApprovalRequest" ADD CONSTRAINT "LoanApprovalRequest_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "LoanApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_postedByUserId_fkey" FOREIGN KEY ("postedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRepayment" ADD CONSTRAINT "LoanRepayment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tier2Membership" ADD CONSTRAINT "Tier2Membership_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PayrollStaff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tier2Membership" ADD CONSTRAINT "Tier2Membership_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Tier2Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollSalaryVersion" ADD CONSTRAINT "PayrollSalaryVersion_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PayrollStaff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollEligibilityVersion" ADD CONSTRAINT "PayrollEligibilityVersion_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PayrollStaff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollStatutoryIdentityVersion" ADD CONSTRAINT "PayrollStatutoryIdentityVersion_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PayrollStaff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollDraftCorrection" ADD CONSTRAINT "PayrollDraftCorrection_rootId_fkey" FOREIGN KEY ("rootId") REFERENCES "PayrollDraftRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollSalaryAmendment" ADD CONSTRAINT "PayrollSalaryAmendment_salaryVersionId_fkey" FOREIGN KEY ("salaryVersionId") REFERENCES "PayrollSalaryVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

