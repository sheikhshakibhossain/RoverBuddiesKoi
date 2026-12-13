import { Router } from "express"
import { authenticate } from "../middlewares/auth.js"
import { listNotifications, markRead, markAllRead } from "../controllers/notifications.js"

const router = Router()
router.get("/", authenticate, listNotifications)
router.put("/:id/read", authenticate, markRead)
router.put("/read-all", authenticate, markAllRead)
export default router
