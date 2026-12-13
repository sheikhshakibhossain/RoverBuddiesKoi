-- Add secondary linked Neon identity (same email via password + Google)
ALTER TABLE "User" ADD COLUMN "neonAuthUserIdSecondary" TEXT;

CREATE UNIQUE INDEX "User_neonAuthUserIdSecondary_key" ON "User"("neonAuthUserIdSecondary");
