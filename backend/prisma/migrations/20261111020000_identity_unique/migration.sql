-- One person, one account: university email and ID must be unique.
-- (NULLs are allowed to coexist, so accounts without these stay unaffected.)
CREATE UNIQUE INDEX "User_universityEmail_key" ON "User"("universityEmail");
CREATE UNIQUE INDEX "User_universityId_key" ON "User"("universityId");
