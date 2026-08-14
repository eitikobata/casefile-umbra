-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CaseStatus" ADD VALUE 'SOLVED';
ALTER TYPE "CaseStatus" ADD VALUE 'FAILED';

-- AlterTable
ALTER TABLE "Case" ADD COLUMN     "accusationAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "resolvedAt" TIMESTAMP(3);
