import { Request, Response, NextFunction } from "express"
import { Role } from "@prisma/client"
import { prisma } from "../db.js"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { requestNeonPasswordReset } from "../services/neonAuth.js"

function assertDev(req: Request) {
  if (!req.user || req.user.role !== Role.DEV) throw new ForbiddenError("Developer access only")
  return req.user
}

// ─── CRM: full account directory (DEV sees everyone, including other DEV accounts)

export async function listDevUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const dev = assertDev(req)
    const { search, role, teamId } = req.query
    const where: any = { organizationId: dev.organizationId }
    if (role && role !== "all") where.role = String(role)
    if (teamId && teamId !== "all") where.teamId = String(teamId)
    if (search && String(search).trim()) {
      const q = String(search).trim()
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { universityId: { contains: q } },
        { whatsapp: { contains: q } },
      ]
    }
    const users = await prisma.user.findMany({
      where,
      include: { team: { select: { id: true, name: true } }, subteams: { include: { subteam: { select: { id: true, name: true } } } } },
      orderBy: { createdAt: "desc" },
    })
    res.json(users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      initials: u.initials,
      batch: u.batch,
      whatsapp: u.whatsapp,
      universityEmail: u.universityEmail || "",
      universityId: u.universityId || "",
      team: u.team?.name || "",
      teamId: u.teamId || "",
      subteams: u.subteams.map((st) => st.subteam.name),
      subteamIds: u.subteams.map((st) => st.subteamId),
      approvalStatus: u.approvalStatus,
      isBlocked: u.isBlocked,
      emailVerified: u.emailVerified,
      onboardingCompleted: u.onboardingCompleted,
      createdAt: u.createdAt,
    })))
  } catch (e) { next(e) }
}

export async function getDevStats(req: Request, res: Response, next: NextFunction) {
  try {
    const dev = assertDev(req)
    const [users, teams, semesters, announcements, events, issues] = await Promise.all([
      prisma.user.count({ where: { organizationId: dev.organizationId } }),
      prisma.team.count({ where: { organizationId: dev.organizationId } }),
      prisma.semester.count({ where: { organizationId: dev.organizationId } }),
      prisma.announcement.count({ where: { organizationId: dev.organizationId } }),
      prisma.teamEvent.count({ where: { organizationId: dev.organizationId } }),
      prisma.issueReport.count({ where: { organizationId: dev.organizationId } }),
    ])
    res.json({ users, teams, semesters, announcements, events, issues })
  } catch (e) { next(e) }
}

// Update any account field. This is the "change data of any user" support tool.
export async function updateDevUser(req: Request, res: Response, next: NextFunction) {
  try {
    const dev = assertDev(req)
    const id = String(req.params.id)
    const target = await prisma.user.findFirst({ where: { id, organizationId: dev.organizationId } })
    if (!target) throw new NotFoundError("User not found")

    const body = req.body || {}
    const data: any = {}

    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (name.length < 2) throw new ValidationError("Name must be at least 2 characters")
      data.name = name
      const parts = name.split(" ").filter(Boolean)
      data.initials = parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase()
    }
    if (body.email !== undefined) {
      const email = String(body.email).trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new ValidationError("Invalid email address")
      const dup = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, id: { not: id } } })
      if (dup) throw new ValidationError("Email already used by another account")
      data.email = email
    }
    if (body.whatsapp !== undefined) data.whatsapp = String(body.whatsapp).trim()
    if (body.batch !== undefined) data.batch = String(body.batch).trim()
    if (body.universityEmail !== undefined) data.universityEmail = String(body.universityEmail).trim() || null
    if (body.universityId !== undefined) data.universityId = String(body.universityId).trim() || null
    if (body.approvalStatus !== undefined) data.approvalStatus = String(body.approvalStatus).toUpperCase()
    if (body.isBlocked !== undefined) data.isBlocked = Boolean(body.isBlocked)
    if (body.role !== undefined) {
      const role = String(body.role).toUpperCase()
      if (!Object.values(Role).includes(role as Role)) throw new ValidationError("Invalid role")
      if (target.id === dev.id && role !== Role.DEV) throw new ValidationError("You cannot demote your own developer account")
      data.role = role as Role
    }
    if (body.teamId !== undefined) {
      if (!body.teamId) data.teamId = null
      else {
        const team = await prisma.team.findFirst({ where: { id: String(body.teamId), organizationId: dev.organizationId } })
        if (!team) throw new NotFoundError("Team not found")
        data.teamId = team.id
      }
    }

    if (Array.isArray(body.subteamIds)) {
      await prisma.userSubteam.deleteMany({ where: { userId: id } })
      for (const sid of body.subteamIds.map(String)) {
        await prisma.userSubteam.create({ data: { userId: id, subteamId: sid } })
      }
    }

    const updated = await prisma.user.update({ where: { id }, data })
    res.json({ ok: true, id: updated.id, name: updated.name, email: updated.email, role: updated.role })
  } catch (e) { next(e) }
}

export async function deleteDevUser(req: Request, res: Response, next: NextFunction) {
  try {
    const dev = assertDev(req)
    const id = String(req.params.id)
    if (id === dev.id) throw new ValidationError("You cannot delete your own account")
    const target = await prisma.user.findFirst({ where: { id, organizationId: dev.organizationId } })
    if (!target) throw new NotFoundError("User not found")
    await prisma.user.delete({ where: { id } })
    res.json({ ok: true, deleted: true })
  } catch (e) { next(e) }
}

// Sends the Neon password-reset email so support can unlock an account
// without ever seeing or setting a password directly.
export async function resetDevUserPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const dev = assertDev(req)
    const id = String(req.params.id)
    const target = await prisma.user.findFirst({ where: { id, organizationId: dev.organizationId } })
    if (!target) throw new NotFoundError("User not found")
    await requestNeonPasswordReset(target.email)
    res.json({ ok: true, message: `Password reset email sent to ${target.email}` })
  } catch (e) { next(e) }
}

// Promote a member to the hidden developer role (or create a brand new dev
// account from an existing sign-in email).
export async function promoteToDev(req: Request, res: Response, next: NextFunction) {
  try {
    const dev = assertDev(req)
    const id = String(req.params.id)
    const target = await prisma.user.findFirst({ where: { id, organizationId: dev.organizationId } })
    if (!target) throw new NotFoundError("User not found")
    const updated = await prisma.user.update({
      where: { id },
      data: { role: Role.DEV, approvalStatus: "APPROVED", onboardingCompleted: true, isBlocked: false },
    })
    res.json({ ok: true, id: updated.id, role: updated.role })
  } catch (e) { next(e) }
}
