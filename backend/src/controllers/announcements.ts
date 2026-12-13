import { Request, Response, NextFunction } from "express"
import { Role } from "@prisma/client"
import { prisma } from "../db.js"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { createNotification } from "../services/notifications.js"
import { isOwnerLike } from "../services/scope.js"

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function canManageAnnouncements(user: NonNullable<Request["user"]>): boolean {
  return isOwnerLike(user.role) || user.role === Role.TEAM_MANAGER || user.role === Role.SUBTEAM_MANAGER
}

function serialize(a: any) {
  return {
    id: a.id,
    title: a.title,
    message: a.message,
    date: a.date || "",
    startTime: a.startTime || "",
    endTime: a.endTime || "",
    teamId: a.teamId,
    teamName: a.team?.name || "",
    subteamId: a.subteamId,
    subteamName: a.subteam?.name || "",
    createdById: a.createdById,
    createdByName: a.createdBy?.role === "DEV" ? "System" : a.createdBy?.name || "",
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  }
}

const INCLUDE = {
  team: { select: { name: true } },
  subteam: { select: { name: true } },
  createdBy: { select: { name: true, role: true } },
} as const

// Announcements are scoped like meetings: org-wide (teamId null) + own team +
// own subteam. DEV sees everything, org owners see the whole organization.
export async function listAnnouncements(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const where: any = { organizationId: user.organizationId }
    if (!isOwnerLike(user.role)) {
      where.AND = [
        { OR: [{ teamId: null }, { teamId: user.teamId ?? "__none__" }] },
        { OR: [{ subteamId: null }, { subteamId: { in: user.subteamIds.length ? user.subteamIds : ["__none__"] } }] },
      ]
    }
    const items = await prisma.announcement.findMany({
      where,
      include: INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 50,
    })
    res.json(items.map(serialize))
  } catch (e) { next(e) }
}

export async function createAnnouncement(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageAnnouncements(user)) throw new ForbiddenError("Only managers can post announcements")

    const title = String(req.body.title || "").trim()
    const message = String(req.body.message || "").trim()
    const date = String(req.body.date || "").trim()
    const startTime = String(req.body.startTime || "").trim()
    const endTime = String(req.body.endTime || "").trim()
    let teamId: string | null = req.body.teamId ? String(req.body.teamId) : null
    let subteamId: string | null = req.body.subteamId ? String(req.body.subteamId) : null

    if (!title) throw new ValidationError("Announcement title is required")
    if (!message) throw new ValidationError("Announcement notice text is required")
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ValidationError("Date must be YYYY-MM-DD")
    if (startTime && !TIME_RE.test(startTime)) throw new ValidationError("Start time must be HH:mm")
    if (endTime && !TIME_RE.test(endTime)) throw new ValidationError("End time must be HH:mm")
    if (startTime && endTime && endTime <= startTime) throw new ValidationError("End time must be after start time")

    // Managers are scoped to their own team/subteam.
    if (user.role === Role.TEAM_MANAGER) {
      teamId = user.teamId
      subteamId = null
    } else if (user.role === Role.SUBTEAM_MANAGER) {
      teamId = user.teamId
      subteamId = subteamId || user.subteamIds[0] || null
      if (subteamId && !user.subteamIds.includes(subteamId)) {
        throw new ForbiddenError("You can only post to your own subteam")
      }
    }

    const created = await prisma.announcement.create({
      data: {
        organizationId: user.organizationId,
        teamId,
        subteamId,
        title,
        message,
        date: date || null,
        startTime: startTime || null,
        endTime: endTime || null,
        createdById: user.id,
      },
      include: INCLUDE,
    })

    // Notify everyone the announcement is visible to.
    const recipients = await prisma.user.findMany({
      where: {
        organizationId: user.organizationId,
        approvalStatus: "APPROVED",
        onboardingCompleted: true,
        role: { not: Role.DEV },
        ...(subteamId
          ? { subteams: { some: { subteamId } } }
          : teamId
            ? { OR: [{ teamId }, { teamId: null }] }
            : {}),
      },
      select: { id: true },
    })
    for (const r of recipients) {
      if (r.id === user.id) continue
      await createNotification(
        r.id,
        "announcement",
        `Announcement: ${title}`,
        `${message.slice(0, 140)}${message.length > 140 ? "…" : ""}${date ? ` · ${date}${startTime ? ` ${startTime}` : ""}` : ""}`,
      )
    }

    res.status(201).json(serialize(created))
  } catch (e) { next(e) }
}

async function loadManagedAnnouncement(user: NonNullable<Request["user"]>, id: string) {
  const item = await prisma.announcement.findUnique({ where: { id }, include: INCLUDE })
  if (!item || item.organizationId !== user.organizationId) throw new NotFoundError("Announcement not found")
  const allowed =
    isOwnerLike(user.role) ||
    item.createdById === user.id ||
    (user.role === Role.TEAM_MANAGER && item.teamId === user.teamId) ||
    (user.role === Role.SUBTEAM_MANAGER && item.subteamId !== null && user.subteamIds.includes(item.subteamId))
  if (!allowed) throw new ForbiddenError("You cannot edit this announcement")
  return item
}

export async function updateAnnouncement(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const id = String(req.params.id)
    await loadManagedAnnouncement(user, id)

    const { title, message, date, startTime, endTime, teamId, subteamId } = req.body
    const updated = await prisma.announcement.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: String(title).trim() } : {}),
        ...(message !== undefined ? { message: String(message).trim() } : {}),
        ...(date !== undefined ? { date: String(date).trim() || null } : {}),
        ...(startTime !== undefined ? { startTime: String(startTime).trim() || null } : {}),
        ...(endTime !== undefined ? { endTime: String(endTime).trim() || null } : {}),
        ...(teamId !== undefined && isOwnerLike(user.role) ? { teamId: teamId ? String(teamId) : null } : {}),
        ...(subteamId !== undefined && isOwnerLike(user.role) ? { subteamId: subteamId ? String(subteamId) : null } : {}),
      },
      include: INCLUDE,
    })
    res.json(serialize(updated))
  } catch (e) { next(e) }
}

export async function deleteAnnouncement(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const id = String(req.params.id)
    await loadManagedAnnouncement(user, id)
    await prisma.announcement.delete({ where: { id } })
    res.json({ ok: true })
  } catch (e) { next(e) }
}
