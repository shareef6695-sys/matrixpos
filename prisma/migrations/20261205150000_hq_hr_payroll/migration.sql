-- CreateEnum
CREATE TYPE "HqEmployeeStatus" AS ENUM ('ACTIVE', 'LEFT');

-- CreateEnum
CREATE TYPE "HqLeaveType" AS ENUM ('ANNUAL', 'SICK', 'UNPAID', 'COMPASSIONATE', 'PARENTAL', 'HAJJ', 'OTHER');

-- CreateEnum
CREATE TYPE "HqLeaveStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "HqClaimStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "HqPayRunKind" AS ENUM ('SAUDI', 'IMPORT');

-- CreateEnum
CREATE TYPE "HqPayRunStatus" AS ENUM ('DRAFT', 'POSTED', 'PAID');

-- CreateTable
CREATE TABLE "HqEmployee" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "jobTitle" TEXT,
    "department" TEXT,
    "status" "HqEmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "leaving" TEXT,
    "nationality" TEXT NOT NULL DEFAULT 'SA',
    "idNumber" TEXT,
    "idExpiry" TIMESTAMP(3),
    "passportNo" TEXT,
    "passportExpiry" TIMESTAMP(3),
    "niNumber" TEXT,
    "gosiRegisteredOn" TIMESTAMP(3),
    "iban" TEXT,
    "bankName" TEXT,
    "basicMinor" INTEGER NOT NULL DEFAULT 0,
    "housingMinor" INTEGER NOT NULL DEFAULT 0,
    "transportMinor" INTEGER NOT NULL DEFAULT 0,
    "otherAllowMinor" INTEGER NOT NULL DEFAULT 0,
    "annualLeaveDays" INTEGER,
    "eosbOpeningMinor" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqEmployee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqLeave" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "type" "HqLeaveType" NOT NULL DEFAULT 'ANNUAL',
    "fromDate" TIMESTAMP(3) NOT NULL,
    "toDate" TIMESTAMP(3) NOT NULL,
    "days" INTEGER NOT NULL,
    "reason" TEXT,
    "status" "HqLeaveStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedById" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqLeave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqExpenseClaim" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "HqClaimStatus" NOT NULL DEFAULT 'DRAFT',
    "netMinor" INTEGER NOT NULL DEFAULT 0,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "postedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "paidFromId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqExpenseClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqExpenseLine" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "netMinor" INTEGER NOT NULL,
    "taxPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "receiptRef" TEXT,

    CONSTRAINT "HqExpenseLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqPayRun" (
    "id" TEXT NOT NULL,
    "kind" "HqPayRunKind" NOT NULL,
    "period" TEXT NOT NULL,
    "payDate" TIMESTAMP(3) NOT NULL,
    "status" "HqPayRunStatus" NOT NULL DEFAULT 'DRAFT',
    "grossMinor" INTEGER NOT NULL DEFAULT 0,
    "netMinor" INTEGER NOT NULL DEFAULT 0,
    "employerCostMinor" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "sourceName" TEXT,
    "createdById" TEXT,
    "postedAt" TIMESTAMP(3),
    "postedById" TEXT,
    "paidAt" TIMESTAMP(3),
    "paidFromId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqPayRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqPayslip" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT,
    "name" TEXT NOT NULL,
    "idNumber" TEXT,
    "iban" TEXT,
    "days" INTEGER NOT NULL DEFAULT 30,
    "basicMinor" INTEGER NOT NULL DEFAULT 0,
    "housingMinor" INTEGER NOT NULL DEFAULT 0,
    "transportMinor" INTEGER NOT NULL DEFAULT 0,
    "otherAllowMinor" INTEGER NOT NULL DEFAULT 0,
    "additionsMinor" INTEGER NOT NULL DEFAULT 0,
    "additionsNote" TEXT,
    "unpaidDays" INTEGER NOT NULL DEFAULT 0,
    "absenceMinor" INTEGER NOT NULL DEFAULT 0,
    "otherDeductMinor" INTEGER NOT NULL DEFAULT 0,
    "deductNote" TEXT,
    "gosiEmployeeMinor" INTEGER NOT NULL DEFAULT 0,
    "gosiEmployerMinor" INTEGER NOT NULL DEFAULT 0,
    "eosbAccrualMinor" INTEGER NOT NULL DEFAULT 0,
    "eosbPaidMinor" INTEGER NOT NULL DEFAULT 0,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "eeNiMinor" INTEGER NOT NULL DEFAULT 0,
    "erNiMinor" INTEGER NOT NULL DEFAULT 0,
    "eePensionMinor" INTEGER NOT NULL DEFAULT 0,
    "erPensionMinor" INTEGER NOT NULL DEFAULT 0,
    "studentLoanMinor" INTEGER NOT NULL DEFAULT 0,
    "grossMinor" INTEGER NOT NULL DEFAULT 0,
    "netMinor" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "HqPayslip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqEmployee_number_key" ON "HqEmployee"("number");

-- CreateIndex
CREATE UNIQUE INDEX "HqEmployee_userId_key" ON "HqEmployee"("userId");

-- CreateIndex
CREATE INDEX "HqEmployee_status_idx" ON "HqEmployee"("status");

-- CreateIndex
CREATE INDEX "HqLeave_employeeId_fromDate_idx" ON "HqLeave"("employeeId", "fromDate");

-- CreateIndex
CREATE INDEX "HqLeave_status_idx" ON "HqLeave"("status");

-- CreateIndex
CREATE UNIQUE INDEX "HqExpenseClaim_number_key" ON "HqExpenseClaim"("number");

-- CreateIndex
CREATE INDEX "HqExpenseClaim_status_idx" ON "HqExpenseClaim"("status");

-- CreateIndex
CREATE UNIQUE INDEX "HqPayRun_kind_period_key" ON "HqPayRun"("kind", "period");

-- CreateIndex
CREATE INDEX "HqPayslip_runId_idx" ON "HqPayslip"("runId");

-- CreateIndex
CREATE INDEX "HqPayslip_employeeId_idx" ON "HqPayslip"("employeeId");

-- AddForeignKey
ALTER TABLE "HqLeave" ADD CONSTRAINT "HqLeave_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "HqEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqExpenseClaim" ADD CONSTRAINT "HqExpenseClaim_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "HqEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqExpenseLine" ADD CONSTRAINT "HqExpenseLine_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "HqExpenseClaim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqPayslip" ADD CONSTRAINT "HqPayslip_runId_fkey" FOREIGN KEY ("runId") REFERENCES "HqPayRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqPayslip" ADD CONSTRAINT "HqPayslip_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "HqEmployee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

