-- Multi-assignee and multi-subteam task assignments.
-- The legacy single columns are kept in sync with the first array entry.
ALTER TABLE "Task"
  ADD COLUMN "assigneeIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "assignedSubteamIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Backfill existing single assignments into the new arrays.
UPDATE "Task"
SET "assigneeIds" = ARRAY["assigneeId"]
WHERE "assigneeId" IS NOT NULL AND cardinality("assigneeIds") = 0;

UPDATE "Task"
SET "assignedSubteamIds" = ARRAY["assignedSubteamId"]
WHERE "assignedSubteamId" IS NOT NULL AND cardinality("assignedSubteamIds") = 0;
