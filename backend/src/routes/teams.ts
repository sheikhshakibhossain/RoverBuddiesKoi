import { Router } from "express"
import { Role } from "@prisma/client"
import {
  createSubteam,
  createTeam,
  deleteSubteam,
  deleteTeam,
  getOrgMeta,
  getPublicTeams,
  getTeams,
  updateSubteam,
  updateTeam,
} from "../controllers/teams.js"
import { authenticate } from "../middlewares/auth.js"
import { authorize } from "../middlewares/rbac.js"

const router = Router()

router.get("/public", getPublicTeams)

router.get("/", authenticate, getTeams)
router.get("/meta", authenticate, getOrgMeta)

router.post("/", authenticate, authorize([Role.ORG_OWNER]), createTeam)
router.put("/:id", authenticate, authorize([Role.ORG_OWNER]), updateTeam)
router.delete("/:id", authenticate, authorize([Role.ORG_OWNER]), deleteTeam)

router.post(
  "/:teamId/subteams",
  authenticate,
  authorize([Role.ORG_OWNER, Role.TEAM_MANAGER]),
  createSubteam
)
router.put(
  "/:teamId/subteams/:id",
  authenticate,
  authorize([Role.ORG_OWNER, Role.TEAM_MANAGER]),
  updateSubteam
)
router.delete(
  "/:teamId/subteams/:id",
  authenticate,
  authorize([Role.ORG_OWNER, Role.TEAM_MANAGER]),
  deleteSubteam
)

export default router
