-- DropIndex
DROP INDEX "evidence_embedding_idx";

-- AlterTable
ALTER TABLE "Evidence" ADD COLUMN     "hasAudio" BOOLEAN NOT NULL DEFAULT false;
