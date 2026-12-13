import { Router } from "express"
import { Role } from "@prisma/client"
import { createMeeting, listMeetings } from "../controllers/meetings.js"
import { authenticate } from "../middlewares/auth.js"
import { authorize } from "../middlewares/rbac.js"

const router = Router()

router.get("/", authenticate, listMeetings)
router.post(
  "/",
  authenticate,
  authorize([Role.ORG_OWNER, Role.TEAM_MANAGER, Role.SUBTEAM_MANAGER]),
  createMeeting
)

export default router
