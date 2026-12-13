import { Router } from "express"
import { Role } from "@prisma/client"
import {
  completeOnboarding,
  createOrganizationOwner,
  deleteAccount,
  forgotPassword,
  getMe,
  getOrganizationOwners,
  updateProfile,
} from "../controllers/auth.js"
import { authenticate } from "../middlewares/auth.js"
import { authorize } from "../middlewares/rbac.js"

const router = Router()

// Sign-in, sign-up, OTP verification, Google OAuth and sessions are handled by Neon Auth.
router.get("/me", authenticate, getMe)
router.put("/onboarding", authenticate, completeOnboarding)
router.put("/me", authenticate, updateProfile)
router.patch("/me", authenticate, updateProfile)
router.delete("/me", authenticate, deleteAccount)
router.post("/forgot-password", forgotPassword)

router.get("/organization-owners", authenticate, authorize([Role.ORG_OWNER]), getOrganizationOwners)
router.post("/organization-owners", authenticate, authorize([Role.ORG_OWNER]), createOrganizationOwner)

export default router
