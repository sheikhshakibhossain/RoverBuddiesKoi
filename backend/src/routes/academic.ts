import { Router } from "express"
import multer from "multer"
import {
  activateTrimester,
  autoScheduleAcademicCalendar,
  createAcademicEvent,
  createTrimester,
  deleteAcademicEvent,
  getAcademicOverview,
  getMyExams,
  updateAcademicEvent,
  updateSemester,
  uploadExamRoutine,
} from "../controllers/academic.js"
import { authenticate } from "../middlewares/auth.js"

const upload = multer({ limits: { fileSize: 10 * 1024 * 1024 } })
const router = Router()

router.get("/", authenticate, getAcademicOverview)
router.get("/exams/me", authenticate, getMyExams)
router.post("/exams/upload", authenticate, upload.single("file"), uploadExamRoutine)

router.post("/trimesters", authenticate, createTrimester)
router.put("/trimesters/:id", authenticate, updateSemester)
router.post("/trimesters/:id/activate", authenticate, activateTrimester)

router.post("/events", authenticate, createAcademicEvent)
router.put("/events/:id", authenticate, updateAcademicEvent)
router.delete("/events/:id", authenticate, deleteAcademicEvent)
router.post("/auto-schedule", authenticate, autoScheduleAcademicCalendar)

export default router
