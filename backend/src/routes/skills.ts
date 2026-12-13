import { Router } from "express"
import { getSkillsCatalog, requestSkill, createSkill, getPendingSkills, approveSkill, rejectSkill } from "../controllers/skills.js"
import { authenticate } from "../middlewares/auth.js"
import { authorize } from "../middlewares/rbac.js"
import { Role } from "@prisma/client"

const router = Router()

router.get("/", authenticate, getSkillsCatalog)
router.post("/request", authenticate, requestSkill)
router.post("/create", authenticate, createSkill)
const MANAGERS = [Role.ORG_OWNER, Role.TEAM_MANAGER, Role.SUBTEAM_MANAGER]
router.get("/pending", authenticate, authorize(MANAGERS), getPendingSkills)
router.put("/:id/approve", authenticate, authorize(MANAGERS), approveSkill)
router.put("/:id/reject", authenticate, authorize(MANAGERS), rejectSkill)

export default router
