-- AlterTable
ALTER TABLE "Task" ADD COLUMN "teamId" TEXT,
ADD COLUMN "subteamId" TEXT,
ADD COLUMN "assignedSubteamId" TEXT;

-- CreateIndex
CREATE INDEX "Task_teamId_idx" ON "Task"("teamId");
CREATE INDEX "Task_subteamId_idx" ON "Task"("subteamId");
CREATE INDEX "Task_assignedSubteamId_idx" ON "Task"("assignedSubteamId");
