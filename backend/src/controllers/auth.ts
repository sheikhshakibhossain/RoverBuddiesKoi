import { Request, Response, NextFunction } from "express"
import { prisma } from "../db.js"
import { UnauthorizedError, ValidationError, NotFoundError } from "../utils/errors.js"
import { Role } from "@prisma/client"
import { createNeonAccount } from "../services/neonAuth.js"
import { notifyManagersAboutUser } from "../services/notifications.js"

function normalizeUniversityEmail(value: unknown): string | null {
  const email = String(value || "").trim().toLowerCase()
  if (!email) return null
  if (!/^[^\s@]+@([a-z0-9-]+\.)*uiu\.ac\.bd$/i.test(email)) {
    throw new ValidationError("University email must end with uiu.ac.bd.")
  }
  return email
}

function normalizeUniversityId(value: unknown): string | null {
  const id = String(value || "").trim()
  if (!id) return null
  if (!/^\d{10}$/.test(id)) {
    throw new ValidationError("University ID must be exactly 10 digits.")
  }
  return id
}

function normalizeWhatsapp(value: unknown): string {
  const raw = String(value || "").trim()
  if (!raw) return ""
  let digits = raw.replace(/\D/g, "")
  if (digits.length === 13 && digits.startsWith("880")) {
    digits = "0" + digits.slice(3)
  } else if (digits.length === 10 && digits.startsWith("1")) {
    digits = "0" + digits
  }
  if (digits.length !== 11 || !digits.startsWith("01")) {
    throw new ValidationError("WhatsApp number must be 11 digits starting with 01 (e.g. +88 01712345678).")
  }
  return digits
}

// One person, one account: reject identity values already used by another user.
// WhatsApp placeholder numbers (dummy defaults) are exempt from the check.
const WHATSAPP_PLACEHOLDERS = new Set(["880123456789", "0123456789"])

async function assertIdentityUnique(opts: {
  selfId: string
  universityEmail?: string | null
  universityId?: string | null
  whatsapp?: string
}) {
  const { selfId, universityEmail, universityId, whatsapp } = opts
  if (universityEmail) {
    const dup = await prisma.user.findFirst({
      where: { universityEmail: { equals: universityEmail, mode: "insensitive" }, id: { not: selfId } },
      select: { id: true },
    })
    if (dup) throw new ValidationError("This university email is already used by another account.")
  }
  if (universityId) {
    const dup = await prisma.user.findFirst({
      where: { universityId, id: { not: selfId } },
      select: { id: true },
    })
    if (dup) throw new ValidationError("This university ID is already used by another account.")
  }
  if (whatsapp && !WHATSAPP_PLACEHOLDERS.has(whatsapp)) {
    const dup = await prisma.user.findFirst({
      where: { whatsapp, id: { not: selfId } },
      select: { id: true },
    })
    if (dup) throw new ValidationError("This WhatsApp number is already used by another account.")
  }
}

function mapAuthUser(user: any) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    requestedRole: user.requestedRole || "",
    initials: user.initials,
    batch: user.batch,
    whatsapp: user.whatsapp,
    universityEmail: user.universityEmail || "",
    universityId: user.universityId || "",
    dateOfBirth: user.dateOfBirth ? new Date(user.dateOfBirth).toISOString().slice(0, 10) : "",
    emailVerified: user.emailVerified,
    onboardingCompleted: user.onboardingCompleted,
    approvalStatus: user.approvalStatus || "APPROVED",
    avatarUrl: user.avatarUrl || "",
    team: user.team?.name || "",
    subteam: user.subteams?.[0]?.subteam?.name || "",
  }
}

async function findUserWithProfile(id: string) {
  return prisma.user.findUnique({
    where: { id },
    include: {
      team: true,
      subteams: { include: { subteam: true } },
    },
  })
}

export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError()
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: {
        team: true,
        subteams: { include: { subteam: true } },
      },
    })

    if (!user) throw new UnauthorizedError()

    res.json(mapAuthUser(user))
  } catch (error) {
    next(error)
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { email } = req.body
    const user = await prisma.user.findUnique({ where: { email } })
    if (user) {
      // Password reset token or email notification
    }
    res.json({ message: "If account exists, password reset instructions have been dispatched." })
  } catch (error) {
    next(error)
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError()
    const userId = req.user.id
    const { name, email, whatsapp, batch, team, teamName, subteam, subteamNames, universityEmail, universityId, dateOfBirth } = req.body

    const updateData: any = {}

    // Name & Initials
    if (name && typeof name === "string" && name.trim()) {
      const trimmedName = name.trim()
      updateData.name = trimmedName
      const parts = trimmedName.split(" ").filter(Boolean)
      updateData.initials = parts.length > 1
        ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
        : trimmedName.slice(0, 2).toUpperCase()
    }

    // Email (ensure unique)
    if (email && typeof email === "string" && email.trim()) {
      const trimmedEmail = email.trim().toLowerCase()
      if (trimmedEmail !== req.user.email) {
        const existing = await prisma.user.findUnique({ where: { email: trimmedEmail } })
        if (existing && existing.id !== userId) {
          throw new ValidationError("Email address is already in use by another account.")
        }
        updateData.email = trimmedEmail
      }
    }

    // WhatsApp
    if (whatsapp !== undefined && typeof whatsapp === "string") {
      updateData.whatsapp = normalizeWhatsapp(whatsapp)
    }

    // Batch
    if (batch !== undefined && typeof batch === "string") {
      updateData.batch = batch.trim()
    }

    if (universityEmail !== undefined) {
      updateData.universityEmail = normalizeUniversityEmail(universityEmail)
    }

    if (universityId !== undefined) {
      updateData.universityId = normalizeUniversityId(universityId)
    }

    if (dateOfBirth !== undefined) {
      const value = String(dateOfBirth || "").trim()
      if (!value) {
        updateData.dateOfBirth = null
      } else {
        const parsed = new Date(value)
        if (Number.isNaN(parsed.getTime())) throw new ValidationError("Invalid date of birth.")
        updateData.dateOfBirth = parsed
      }
    }

    // Team
    const targetTeamName = (teamName || team || "").trim()
    let teamId = req.user.teamId
    if (targetTeamName) {
      const foundTeam = await prisma.team.findFirst({
        where: { name: targetTeamName, organizationId: req.user.organizationId },
      })
      if (foundTeam) {
        updateData.teamId = foundTeam.id
        teamId = foundTeam.id
      }
    }

    // Block duplicates before saving — one person, one account
    await assertIdentityUnique({
      selfId: userId,
      universityEmail: (updateData.universityEmail as string | null | undefined) ?? undefined,
      universityId: (updateData.universityId as string | null | undefined) ?? undefined,
      whatsapp: updateData.whatsapp as string | undefined,
    })

    // Apply User table updates (Role is purposely NOT included, preserving existing role)
    if (Object.keys(updateData).length > 0) {
      await prisma.user.update({
        where: { id: userId },
        data: updateData,
      })
    }

    // Subteam updates
    const targetSubteams: string[] = []
    if (Array.isArray(subteamNames) && subteamNames.length > 0) {
      targetSubteams.push(...subteamNames.filter(Boolean))
    } else if (subteam && typeof subteam === "string" && subteam.trim()) {
      targetSubteams.push(subteam.trim())
    }

    if (targetSubteams.length > 0) {
      if (!teamId) {
        throw new ValidationError("Please select a team before selecting a subteam.")
      }

      // Only existing owner-managed subteams can be assigned
      const resolvedSubteamIds: string[] = []
      for (const stName of targetSubteams) {
        const st = await prisma.subteam.findFirst({
          where: { name: stName, teamId },
        })
        if (!st) {
          throw new ValidationError(`Subteam "${stName}" does not exist in the selected team.`)
        }
        resolvedSubteamIds.push(st.id)
      }

      await prisma.userSubteam.deleteMany({
        where: { userId },
      })

      for (const subteamId of [...new Set(resolvedSubteamIds)]) {
        await prisma.userSubteam.create({
          data: { userId, subteamId },
        })
      }
    }

    // Fetch refreshed user record
    const updatedUser = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        team: true,
        subteams: { include: { subteam: true } },
      },
    })

    if (!updatedUser) throw new NotFoundError("User not found")

    res.json({
      message: "Profile updated successfully",
      user: mapAuthUser(updatedUser),
    })
  } catch (error) {
    next(error)
  }
}

export async function completeOnboarding(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError()

    const userId = req.user.id
    const {
      name,
      universityEmail,
      universityId,
      batch,
      dateOfBirth,
      whatsapp,
      role,
      teamName,
      team,
      subteam,
      subteamNames,
    } = req.body

    const updateData: any = { onboardingCompleted: true }

    if (name !== undefined) {
      const trimmedName = String(name || "").trim()
      if (trimmedName.length > 0) {
        if (trimmedName.length < 2) throw new ValidationError("Name must be at least 2 characters.")
        updateData.name = trimmedName
        const parts = trimmedName.split(" ").filter(Boolean)
        updateData.initials = parts.length > 1
          ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
          : trimmedName.slice(0, 2).toUpperCase()
      }
    }

    if (universityEmail !== undefined) {
      updateData.universityEmail = normalizeUniversityEmail(universityEmail)
    }

    if (universityId !== undefined) {
      updateData.universityId = normalizeUniversityId(universityId)
    }

    if (batch !== undefined) {
      updateData.batch = String(batch || "").trim()
    }

    if (whatsapp !== undefined) {
      updateData.whatsapp = normalizeWhatsapp(whatsapp)
    }

    if (dateOfBirth !== undefined) {
      const value = String(dateOfBirth || "").trim()
      if (!value) {
        updateData.dateOfBirth = null
      } else {
        const parsed = new Date(value)
        if (Number.isNaN(parsed.getTime())) throw new ValidationError("Invalid date of birth.")
        updateData.dateOfBirth = parsed
      }
    }

    // Elevated roles are never granted directly. They are stored as a pending request
    // that an Organization Owner approves from the Members page.
    if (role !== undefined && role !== null && role !== "") {
      const roleKey = String(role).toUpperCase()
      const roleMap: Record<string, Role> = {
        MEMBER: Role.MEMBER,
        SUBTEAM_MANAGER: Role.SUBTEAM_MANAGER,
        TEAM_MANAGER: Role.TEAM_MANAGER,
      }
      if (!roleMap[roleKey]) {
        throw new ValidationError("Organization Owner accounts cannot be self-assigned.")
      }
      const requested = roleMap[roleKey]
      if (requested === req.user.role || requested === Role.MEMBER) {
        updateData.requestedRole = null
      } else {
        updateData.requestedRole = requested
      }
    }

    let targetSubteams: string[] = []
    if (Array.isArray(subteamNames)) {
      targetSubteams = subteamNames.filter(Boolean).map(String)
    } else if (typeof subteamNames === "string" && subteamNames.trim()) {
      targetSubteams = [subteamNames.trim()]
    } else if (typeof subteam === "string" && subteam.trim()) {
      targetSubteams = [subteam.trim()]
    }

    const targetTeamName = String(teamName || team || "").trim()
    let teamId = req.user.teamId
    let teamChanged = false

    if (targetTeamName) {
      const foundTeam = await prisma.team.findFirst({
        where: { name: targetTeamName, organizationId: req.user.organizationId },
      })
      if (!foundTeam) {
        throw new ValidationError("Selected team does not exist. Please ask an Organization Owner to create it first.")
      }
      updateData.teamId = foundTeam.id
      teamId = foundTeam.id
      teamChanged = true
    }

    const resolvedSubteamIds: string[] = []
    if (targetSubteams.length > 0) {
      if (!teamId) throw new ValidationError("Please select a team before selecting a subteam.")
      for (const stName of targetSubteams) {
        const st = await prisma.subteam.findFirst({
          where: { name: stName, teamId },
        })
        if (!st) throw new ValidationError(`Subteam "${stName}" does not exist in the selected team.`)
        resolvedSubteamIds.push(st.id)
      }
    }

    // Block duplicates before saving — one person, one account
    await assertIdentityUnique({
      selfId: userId,
      universityEmail: (updateData.universityEmail as string | null | undefined) ?? undefined,
      universityId: (updateData.universityId as string | null | undefined) ?? undefined,
      whatsapp: updateData.whatsapp as string | undefined,
    })

    const before = await prisma.user.findUnique({
      where: { id: userId },
      select: { onboardingCompleted: true, approvalStatus: true },
    })

    await prisma.user.update({
      where: { id: userId },
      data: updateData,
    })

    if (resolvedSubteamIds.length > 0 || teamChanged) {
      await prisma.userSubteam.deleteMany({ where: { userId } })
      for (const subteamId of [...new Set(resolvedSubteamIds)]) {
        await prisma.userSubteam.create({ data: { userId, subteamId } })
      }
    }

    const updatedUser = await findUserWithProfile(userId)
    if (!updatedUser) throw new NotFoundError("User not found")

    // The first completed profile is the "member request" managers need to see.
    if (before?.onboardingCompleted === false && updatedUser.approvalStatus === "PENDING") {
      await notifyManagersAboutUser(
        updatedUser,
        {
          type: "member_request",
          title: "New member request",
          message: `${updatedUser.name} submitted a profile for approval${updatedUser.team ? ` (${updatedUser.team})` : ""}.`,
        },
      )
    }

    res.json({
      message: "Profile setup completed.",
      user: mapAuthUser(updatedUser),
    })
  } catch (error) {
    next(error)
  }
}

export async function getOrganizationOwners(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError()

    const owners = await prisma.user.findMany({
      where: {
        organizationId: req.user.organizationId,
        role: req.user.role === Role.DEV ? { in: [Role.ORG_OWNER, Role.DEV] } : Role.ORG_OWNER,
      },
      select: {
        id: true,
        name: true,
        email: true,
        whatsapp: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    })

    res.json(owners)
  } catch (error) {
    next(error)
  }
}

export async function createOrganizationOwner(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError()

    const existingUserId = String(req.body.existingUserId || "").trim()

    // Promote an existing member to Organization Owner.
    if (existingUserId) {
      const member = await prisma.user.findFirst({
        where: { id: existingUserId, organizationId: req.user.organizationId },
        select: { id: true, name: true, email: true, role: true },
      })
      if (!member) throw new NotFoundError("Member not found")
      if (member.role === Role.DEV) throw new NotFoundError("Member not found")
      if (member.role === Role.ORG_OWNER) {
        throw new ValidationError("This member is already an Organization Owner")
      }

      const [, , owner] = await prisma.$transaction([
        prisma.userSubteam.deleteMany({ where: { userId: member.id } }),
        prisma.user.updateMany({
          where: { id: member.id },
          data: {
            role: Role.ORG_OWNER,
            requestedRole: null,
            teamId: null,
            isBlocked: false,
            approvalStatus: "APPROVED",
            onboardingCompleted: true,
          },
        }),
        prisma.user.findUniqueOrThrow({
          where: { id: member.id },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            whatsapp: true,
            createdAt: true,
          },
        }),
      ])

      res.json({ message: "Member promoted to Organization Owner successfully", user: owner })
      return
    }

    const name = String(req.body.name || "").trim()
    const email = String(req.body.email || "").trim().toLowerCase()
    const password = String(req.body.password || "")
    const whatsapp = String(req.body.whatsapp || "880123456789").trim()

    if (name.length < 2) throw new ValidationError("Name must be at least 2 characters")
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new ValidationError("Invalid email address")
    if (password.length < 6) throw new ValidationError("Password must be at least 6 characters")

    const existing = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    })
    if (existing) throw new ValidationError("An account with this email already exists")

    const neonUser = await createNeonAccount({ name, email, password })
    const initials = name
      .split(" ")
      .map((part) => part[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)

    const owner = await prisma.user.create({
      data: {
        name,
        email,
        neonAuthUserId: neonUser.id,
        initials,
        role: Role.ORG_OWNER,
        organizationId: req.user.organizationId,
        batch: String(req.body.batch || "2024"),
        whatsapp,
        emailVerified: neonUser.emailVerified === true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        whatsapp: true,
        createdAt: true,
      },
    })

    res.status(201).json({ message: "Organization owner created successfully", user: owner })
  } catch (error) {
    next(error)
  }
}

export async function deleteAccount(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new UnauthorizedError()
    
    // Prisma will handle cascading deletes if configured in schema, 
    // otherwise we can just delete the user and rely on cascading.
    await prisma.user.delete({
      where: { id: req.user.id }
    })

    res.json({ message: "Account deleted successfully." })
  } catch (error) {
    next(error)
  }
}
