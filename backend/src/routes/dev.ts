import { Router } from "express"
import {
  deleteDevUser,
  getDevStats,
  listDevUsers,
  promoteToDev,
  resetDevUserPassword,
  updateDevUser,
} from "../controllers/dev.js"
import { authenticate } from "../middlewares/auth.js"
import { authorize } from "../middlewares/rbac.js"
import { Role } from "@prisma/client"

const router = Router()

// Every developer route is locked to the hidden DEV role.
router.use(authenticate, authorize([Role.DEV]))

router.get("/stats", getDevStats)
router.get("/users", listDevUsers)
router.patch("/users/:id", updateDevUser)
router.delete("/users/:id", deleteDevUser)
router.post("/users/:id/reset-password", resetDevUserPassword)
router.post("/users/:id/promote-dev", promoteToDev)

export default router
