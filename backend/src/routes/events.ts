import { Router } from "express"
import { checkinEvent, createEvent, deleteEvent, listEvents, updateEvent } from "../controllers/events.js"
import { authenticate } from "../middlewares/auth.js"

const router = Router()

router.get("/", authenticate, listEvents)
router.post("/", authenticate, createEvent)
router.put("/:id", authenticate, updateEvent)
router.delete("/:id", authenticate, deleteEvent)
router.post("/:id/checkin", authenticate, checkinEvent)

export default router
