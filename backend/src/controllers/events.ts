import { Request, Response, NextFunction } from "express"
import { Role } from "@prisma/client"
import { prisma } from "../db.js"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { createNotification } from "../services/notifications.js"
import { isOwnerLike } from "../services/scope.js"

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function canManageEvents(user: NonNullable<Request["user"]>): boolean {
  return isOwnerLike(user.role) || user.role === Role.TEAM_MANAGER || user.role === Role.SUBTEAM_MANAGER
}

type EventDate = { date: string; startTime?: string; endTime?: string }

function normalizeDates(raw: unknown): EventDate[] {
  if (!Array.isArray(raw)) return []
  const out: EventDate[] = []
  for (const entry of raw) {
    if (typeof entry === "string") {
      if (/^\d{4}-\d{2}-\d{2}$/.test(entry)) out.push({ date: entry })
      continue
    }
    if (entry && typeof entry === "object") {
      const date = String((entry as any).date || "").trim()
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
      const startTime = String((entry as any).startTime || "").trim()
      const endTime = String((entry as any).endTime || "").trim()
      if (startTime && !TIME_RE.test(startTime)) throw new ValidationError("Event start time must be HH:mm")
      if (endTime && !TIME_RE.test(endTime)) throw new ValidationError("Event end time must be HH:mm")
      out.push({ date, ...(startTime ? { startTime } : {}), ...(endTime ? { endTime } : {}) })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

function serialize(e: any, viewerId: string) {
  const mine = (e.checkins || []).find((c: any) => c.userId === viewerId)
  return {
    id: e.id,
    name: e.name,
    dates: Array.isArray(e.dates) ? e.dates : [],
    location: e.location,
    description: e.description,
    checkinDeadline: e.checkinDeadline,
    allowCheckin: e.allowCheckin,
    memberIds: e.memberIds || [],
    memberNames: e.memberNames || [],
    teamId: e.teamId,
    teamName: e.team?.name || "",
    subteamId: e.subteamId,
    subteamName: e.subteam?.name || "",
    createdById: e.createdById,
    createdByName: e.createdBy?.role === "DEV" ? "System" : e.createdBy?.name || "",
    createdAt: e.createdAt,
    checkinCount: (e.checkins || []).filter((c: any) => c.status === "GOING").length,
    declinedCount: (e.checkins || []).filter((c: any) => c.status === "DECLINED").length,
    myStatus: mine?.status || null,
  }
}

const INCLUDE = {
  team: { select: { name: true } },
  subteam: { select: { name: true } },
  createdBy: { select: { name: true, role: true } },
  checkins: { select: { userId: true, status: true } },
} as const

async function memberNames(ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
  const map = new Map(users.map((u) => [u.id, u.name]))
  return ids.map((id) => map.get(id) || "").filter(Boolean)
}

export async function listEvents(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const where: any = { organizationId: user.organizationId }
    if (!isOwnerLike(user.role)) {
      where.AND = [
        { OR: [{ teamId: null }, { teamId: user.teamId ?? "__none__" }] },
        { OR: [{ subteamId: null }, { subteamId: { in: user.subteamIds.length ? user.subteamIds : ["__none__"] } }] },
      ]
    }
    const items = await prisma.teamEvent.findMany({
      where,
      include: INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 100,
    })
    const allMemberIds = Array.from(new Set(items.flatMap((i) => i.memberIds)))
    const nameById = new Map(
      (await prisma.user.findMany({ where: { id: { in: allMemberIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])
    )
    res.json(items.map((e) => serialize({ ...e, memberNames: e.memberIds.map((id) => nameById.get(id)).filter(Boolean) }, user.id)))
  } catch (e) { next(e) }
}

export async function createEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageEvents(user)) throw new ForbiddenError("Only managers can create events")

    const name = String(req.body.name || "").trim()
    const location = String(req.body.location || "").trim()
    const description = String(req.body.description || "").trim()
    const allowCheckin = req.body.allowCheckin !== false
    const dates = normalizeDates(req.body.dates)
    const memberIds: string[] = Array.isArray(req.body.memberIds)
      ? Array.from(new Set<string>(req.body.memberIds.map((v: any) => String(v)))).filter(Boolean)
      : []
    let teamId: string | null = req.body.teamId ? String(req.body.teamId) : user.teamId
    let subteamId: string | null = req.body.subteamId ? String(req.body.subteamId) : null

    if (!name) throw new ValidationError("Event name is required")
    if (!location) throw new ValidationError("Event location is required")
    if (dates.length === 0) throw new ValidationError("Add at least one event date")
    let checkinDeadline: Date | null = null
    if (req.body.checkinDeadline) {
      const parsed = new Date(req.body.checkinDeadline)
      if (Number.isNaN(parsed.getTime())) throw new ValidationError("Check-in deadline is invalid")
      checkinDeadline = parsed
    }

    if (user.role === Role.TEAM_MANAGER) { teamId = user.teamId; subteamId = null }
    if (user.role === Role.SUBTEAM_MANAGER) {
      teamId = user.teamId
      subteamId = subteamId || user.subteamIds[0] || null
      if (subteamId && !user.subteamIds.includes(subteamId)) throw new ForbiddenError("You can only post to your own subteam")
    }

    const created = await prisma.teamEvent.create({
      data: {
        organizationId: user.organizationId,
        teamId,
        subteamId,
        name,
        dates: dates as any,
        location,
        description,
        checkinDeadline,
        allowCheckin,
        memberIds,
        createdById: user.id,
      },
      include: INCLUDE,
    })

    // Notify the whole scope: the event is on everyone's dashboard + notifications.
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
      const isGoing = memberIds.includes(r.id)
      await createNotification(
        r.id,
        "event_created",
        `New event: ${name}`,
        `${dates[0].date}${dates.length > 1 ? ` (+${dates.length - 1} more day${dates.length > 2 ? "s" : ""})` : ""} · ${location}${isGoing ? " · You are on the event list" : ""}`,
      )
    }

    const names = await memberNames(created.memberIds)
    res.status(201).json(serialize({ ...created, memberNames: names }, user.id))
  } catch (e) { next(e) }
}

async function loadManagedEvent(user: NonNullable<Request["user"]>, id: string) {
  const item = await prisma.teamEvent.findUnique({ where: { id }, include: INCLUDE })
  if (!item || item.organizationId !== user.organizationId) throw new NotFoundError("Event not found")
  const allowed =
    isOwnerLike(user.role) ||
    item.createdById === user.id ||
    (user.role === Role.TEAM_MANAGER && item.teamId === user.teamId) ||
    (user.role === Role.SUBTEAM_MANAGER && item.subteamId !== null && user.subteamIds.includes(item.subteamId))
  if (!allowed) throw new ForbiddenError("You cannot edit this event")
  return item
}

export async function updateEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const id = String(req.params.id)
    const existing = await loadManagedEvent(user, id)

    const body = req.body || {}
    const dates = body.dates !== undefined ? normalizeDates(body.dates) : undefined
    if (dates && dates.length === 0) throw new ValidationError("Add at least one event date")

    let memberIds: string[] | undefined
    if (body.memberIds !== undefined) {
      memberIds = Array.from(new Set<string>((Array.isArray(body.memberIds) ? body.memberIds : []).map((v: any) => String(v)))).filter(Boolean)
    }

    const updated = await prisma.teamEvent.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.location !== undefined ? { location: String(body.location).trim() } : {}),
        ...(body.description !== undefined ? { description: String(body.description).trim() } : {}),
        ...(dates !== undefined ? { dates: dates as any } : {}),
        ...(body.checkinDeadline !== undefined
          ? { checkinDeadline: body.checkinDeadline ? new Date(body.checkinDeadline) : null }
          : {}),
        ...(body.allowCheckin !== undefined ? { allowCheckin: Boolean(body.allowCheckin) } : {}),
        ...(memberIds !== undefined ? { memberIds } : {}),
      },
      include: INCLUDE,
    })

    // Newly added members get a task-style notification (and the event shows up
    // as an individual item in their My Space).
    if (memberIds !== undefined) {
      const added = memberIds.filter((m) => !existing.memberIds.includes(m))
      for (const m of added) {
        if (m === user.id) continue
        await createNotification(m, "event_assigned", `You are on the event list: ${updated.name}`, `${updated.location} · Check-in deadline ${updated.checkinDeadline ? updated.checkinDeadline.toISOString().slice(0, 10) : "not set"}`)
      }
    }

    const names = await memberNames(updated.memberIds)
    res.json(serialize({ ...updated, memberNames: names }, user.id))
  } catch (e) { next(e) }
}

export async function deleteEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const id = String(req.params.id)
    await loadManagedEvent(user, id)
    await prisma.teamEvent.delete({ where: { id } })
    res.json({ ok: true })
  } catch (e) { next(e) }
}

// A member answers "will I go?" for an event they are on the list for.
export async function checkinEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const id = String(req.params.id)
    const status = String(req.body.status || "").toUpperCase()
    if (status !== "GOING" && status !== "DECLINED") throw new ValidationError("status must be GOING or DECLINED")

    const event = await prisma.teamEvent.findUnique({ where: { id } })
    if (!event || event.organizationId !== user.organizationId) throw new NotFoundError("Event not found")
    if (!event.memberIds.includes(user.id) && !isOwnerLike(user.role)) {
      throw new ForbiddenError("You are not on this event's member list")
    }
    if (!event.allowCheckin) throw new ForbiddenError("Check-in is disabled for this event")
    if (event.checkinDeadline && new Date() > event.checkinDeadline) {
      throw new ForbiddenError("The check-in deadline has passed")
    }

    const checkin = await prisma.eventCheckin.upsert({
      where: { eventId_userId: { eventId: id, userId: user.id } },
      create: { eventId: id, userId: user.id, status },
      update: { status },
    })

    // Tell the event creator about the response.
    if (event.createdById !== user.id) {
      await createNotification(
        event.createdById,
        "event_checkin",
        `Check-in update: ${event.name}`,
        `${user.name} responded "${status === "GOING" ? "Going" : "Not going"}".`,
      )
    }

    res.json({ ok: true, status: checkin.status })
  } catch (e) { next(e) }
}
