-- AlterTable
ALTER TABLE "User" DROP COLUMN "spotifyId",
DROP COLUMN "accessToken",
DROP COLUMN "refreshToken",
ADD COLUMN "email" TEXT NOT NULL DEFAULT '',
ADD COLUMN "passwordHash" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- AlterTable (remove defaults after backfill)
ALTER TABLE "User" ALTER COLUMN "email" DROP DEFAULT,
ALTER COLUMN "passwordHash" DROP DEFAULT;
