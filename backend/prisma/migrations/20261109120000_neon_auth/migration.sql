-- DropIndex
DROP INDEX "User_googleId_key";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "googleId",
DROP COLUMN "passwordHash",
DROP COLUMN "verificationAttempts",
DROP COLUMN "verificationCode",
DROP COLUMN "verificationExpires",
ADD COLUMN     "neonAuthUserId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_neonAuthUserId_key" ON "User"("neonAuthUserId");

