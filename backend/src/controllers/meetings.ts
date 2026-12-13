import { Request, Response, NextFunction } from "express"
import { DayOfWeek } from "@prisma/client"
import { prisma } from "../db.js"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { isOwnerLike } from "../services/scope.js"
import { createNotification } from "../services/notifications.js"

const DAYS: DayOfWeek[] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

const meetingInclude = {
  team: { select: { name: true } },
  subteam: { select: { name: true } },
  createdBy: { select: { name: true, role: true } },
} as const

function formatMeeting(m: any) {
  return {
    id: m.id,
    title: m.title,
    teamId: m.teamId,
    teamName: m.team?.name ?? "",
    subteamId: m.subteamId,
    subteamName: m.subteam?.name ?? null,
    day: m.day,
    startTime: m.startTime,
    endTime: m.endTime,
    attendeeCount: m.attendeeCount,
    createdByName: m.createdBy?.role === "DEV" ? "System" : m.createdBy?.name ?? "",
    createdAt: m.createdAt,
  }
}

// Owner: whole org. Team manager: own team. Subteam manager & member: own team's
// team-wide meetings plus meetings for their own subteams.
export async function listMeetings(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const where: any = { organizationId: currentUser.organizationId }

    if (currentUser.role === "TEAM_MANAGER") {
      where.teamId = currentUser.teamId || "__none__"
    } else if (!isOwnerLike(currentUser.role)) {
      where.teamId = currentUser.teamId || "__none__"
      where.OR = [
        { subteamId: null },
        { subteamId: { in: currentUser.subteamIds } },
      ]
    }

    const meetings = await prisma.meeting.findMany({
      where,
      include: meetingInclude,
      orderBy: { createdAt: "desc" },
      take: 20,
    })

    res.json(meetings.map(formatMeeting))
  } catch (error) {
    next(error)
  }
}

export async function createMeeting(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const title = String(req.body.title || "").trim()
    const teamId = String(req.body.teamId || "")
    const subteamId = req.body.subteamId ? String(req.body.subteamId) : null
    const day = String(req.body.day || "") as DayOfWeek
    const startTime = String(req.body.startTime || "")
    const endTime = String(req.body.endTime || "")
    const attendeeCount = Math.max(0, parseInt(String(req.body.attendeeCount ?? 0), 10) || 0)

    if (!title) throw new ValidationError("Meeting title is required")
    if (!teamId) throw new ValidationError("Team is required")
    if (!DAYS.includes(day)) throw new ValidationError("Invalid meeting day")
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) throw new ValidationError("Meeting times must be HH:mm")
    if (endTime <= startTime) throw new ValidationError("Meeting end time must be after start time")

    const team = await prisma.team.findFirst({
      where: { id: teamId, organizationId: currentUser.organizationId },
    })
    if (!team) throw new NotFoundError("Team not found")

    if (subteamId) {
      const subteam = await prisma.subteam.findFirst({ where: { id: subteamId, teamId: team.id } })
      if (!subteam) throw new NotFoundError("Subteam not found in this team")
    }

    if (currentUser.role === "TEAM_MANAGER") {
      if (team.id !== currentUser.teamId) {
        throw new ForbiddenError("Team managers can only schedule meetings for their own team")
      }
    } else if (currentUser.role === "SUBTEAM_MANAGER") {
      if (!subteamId || !currentUser.subteamIds.includes(subteamId)) {
        throw new ForbiddenError("Subteam managers can only schedule meetings for their own subteam")
      }
    } else if (!isOwnerLike(currentUser.role)) {
      throw new ForbiddenError("You are not allowed to schedule meetings")
    }

    const meeting = await prisma.meeting.create({
      data: {
        organizationId: currentUser.organizationId,
        teamId: team.id,
        subteamId,
        title,
        day,
        startTime,
        endTime,
        attendeeCount,
        createdById: currentUser.id,
      },
      include: meetingInclude,
    })

    // Every member who can see the meeting also gets a notification.
    const recipients = await prisma.user.findMany({
      where: {
        organizationId: currentUser.organizationId,
        approvalStatus: "APPROVED",
        onboardingCompleted: true,
        role: { not: "DEV" },
        ...(subteamId
          ? { subteams: { some: { subteamId } } }
          : { teamId: team.id }),
      },
      select: { id: true },
    })
    const when = `${day} ${startTime}–${endTime}`
    for (const r of recipients) {
      if (r.id === currentUser.id) continue
      await createNotification(
        r.id,
        "meeting_scheduled",
        `Meeting scheduled: ${title}`,
        `${when}${subteamId ? ` · ${meeting.subteam?.name ?? "Subteam"}` : ` · ${team.name}`} · Scheduled by ${currentUser.name}`,
      )
    }

    res.status(201).json(formatMeeting(meeting))
  } catch (error) {
    next(error)
  }
}
