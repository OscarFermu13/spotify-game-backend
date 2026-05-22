-- AlterTable
ALTER TABLE "SessionTrack" ADD COLUMN     "previewUrl" TEXT,
ALTER COLUMN "uri" DROP NOT NULL;
