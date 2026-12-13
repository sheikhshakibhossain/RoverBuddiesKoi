import { Router } from "express"
import { processChat } from "../controllers/chat.js"
import { authenticate } from "../middlewares/auth.js"

const router = Router()

// Read-only rule-based assistant (node-nlp, no AI APIs). Auth required.
router.post("/chat", authenticate, processChat)

export default router
