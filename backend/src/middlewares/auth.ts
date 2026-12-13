import { Request, Response, NextFunction } from "express"
import { ForbiddenError, UnauthorizedError } from "../utils/errors.js"
import { prisma } from "../db.js"
import { Role } from "@prisma/client"
import { resolveLocalUser, verifyNeonAccessToken } from "../services/neonAuth.js"

export interface AuthenticatedUser {
  id: string
  email: string
  name: string
  role: Role
  organizationId: string
  teamId: string | null
  subteamIds: string[]
  approvalStatus: string
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedError("Authentication token is missing")
    }

    const token = authHeader.split(" ")[1]
    const claims = await verifyNeonAccessToken(token)
    if (claims.emailVerified !== true) {
      throw new ForbiddenError("Verify your email to continue.")
    }
    const localUser = await resolveLocalUser(claims)

    const user = await prisma.user.findUnique({
      where: { id: localUser.id },
      include: {
        subteams: true,
      },
    })

    if (!user) {
      throw new UnauthorizedError("User profile not found")
    }
    if (user.isBlocked) {
      throw new ForbiddenError("Your access has been blocked by a manager. Contact your team manager.")
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: user.organizationId,
      teamId: user.teamId,
      subteamIds: user.subteams.map((st) => st.subteamId),
      approvalStatus: user.approvalStatus || "APPROVED",
    }

    // Block unapproved users from protected routes, but keep the routes that are
    // part of registration open: auth/profile setup, approval actions,
    // notifications and routine uploads.
    // NOTE: inside a router req.path is relative to the mount point, so check
    // originalUrl as well for the full API prefix.
    const path = req.path || req.url || ""
    const originalUrl = req.originalUrl || ""
    const isAuthRoute =
      originalUrl.startsWith("/api/auth") ||
      path.includes("/auth") ||
      path.includes("/me") ||
      path.includes("/onboarding") ||
      path.includes("/logout")
    // Class routines are strictly user-scoped. A new member must be able to
    // upload a routine (or skip it) during registration, before a manager
    // approves the account — otherwise registration reports "pending approval".
    const isRoutineRoute = originalUrl.startsWith("/api/routines")
    const isAllowed =
      isAuthRoute ||
      isRoutineRoute ||
      path.includes("approve") ||
      path.includes("reject") ||
      path.includes("pending-approvals") ||
      path.includes("notifications")
    if (user.approvalStatus !== "APPROVED" && !isAllowed) {
      throw new ForbiddenError("Your account is pending approval.")
    }

    next()
  } catch (error) {
    next(error)
  }
}
