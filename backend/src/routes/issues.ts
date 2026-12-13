import { Router } from "express"
import { Role } from "@prisma/client"
import { createIssue, listIssues, updateIssueStatus } from "../controllers/issues.js"
import { authenticate } from "../middlewares/auth.js"
import { authorize } from "../middlewares/rbac.js"

const router = Router()

// Every signed-in member can submit and view (scoped) reports.
router.get("/", authenticate, listIssues)
router.post("/", authenticate, createIssue)
// Only managers can change the status of a report.
router.patch("/:id/status", authenticate, authorize([Role.ORG_OWNER, Role.TEAM_MANAGER, Role.SUBTEAM_MANAGER]), updateIssueStatus)

export default router
