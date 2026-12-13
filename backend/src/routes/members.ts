import { Router } from "express"
import { assignMember, getMembers, getMemberById, getPendingApprovals, approveMember, rejectMember, deleteMember, getPendingRoles, setMemberAccess, updateRole } from "../controllers/members.js"
import { authenticate } from "../middlewares/auth.js"
import { authorize } from "../middlewares/rbac.js"
import { Role } from "@prisma/client"

const router = Router()

router.get("/", authenticate, getMembers)
router.get("/pending-roles", authenticate, authorize([Role.ORG_OWNER, Role.TEAM_MANAGER]), getPendingRoles)
router.get("/pending-approvals", authenticate, getPendingApprovals)
router.get("/:id", authenticate, getMemberById)
router.put("/:id/role", authenticate, authorize([Role.ORG_OWNER, Role.TEAM_MANAGER]), updateRole)
router.put("/:id/assign", authenticate, authorize([Role.ORG_OWNER, Role.TEAM_MANAGER]), assignMember)
router.put("/:id/access", authenticate, authorize([Role.ORG_OWNER, Role.TEAM_MANAGER, Role.SUBTEAM_MANAGER]), setMemberAccess)

router.put("/:id/approve", authenticate, approveMember)
router.put("/:id/reject", authenticate, rejectMember)
router.delete("/:id", authenticate, authorize([Role.ORG_OWNER]), deleteMember)

export default router
