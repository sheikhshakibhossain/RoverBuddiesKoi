import { Router } from "express"
import { createAnnouncement, deleteAnnouncement, listAnnouncements, updateAnnouncement } from "../controllers/announcements.js"
import { authenticate } from "../middlewares/auth.js"

const router = Router()

router.get("/", authenticate, listAnnouncements)
router.post("/", authenticate, createAnnouncement)
router.put("/:id", authenticate, updateAnnouncement)
router.delete("/:id", authenticate, deleteAnnouncement)

export default router
