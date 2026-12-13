import { Request, Response, NextFunction } from "express"
import { Role } from "@prisma/client"
import { prisma } from "../db.js"
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js"
import { isOwnerLike } from "../services/scope.js"
import { parseExamExcel } from "../services/examParser.js"
import { createNotification } from "../services/notifications.js"

function canManageCalendar(user: NonNullable<Request["user"]>): boolean {
  return isOwnerLike(user.role)
}

function serializeEvent(e: any) {
  return {
    id: e.id,
    title: e.title,
    description: e.description || "",
    category: e.category,
    startDate: e.startDate,
    endDate: e.endDate,
    startTime: e.startTime || "",
    endTime: e.endTime || "",
    semesterId: e.semesterId,
    createdAt: e.createdAt,
  }
}

function serializeSemester(s: any) {
  return {
    id: s.id,
    name: s.name,
    startDate: s.startDate,
    endDate: s.endDate,
    routineDeadline: s.routineDeadline,
    isActive: s.isActive,
  }
}

// Everything the calendar widgets need in one call.
export async function getAcademicOverview(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const [semesters, events] = await Promise.all([
      prisma.semester.findMany({ where: { organizationId: user.organizationId }, orderBy: { startDate: "desc" } }),
      prisma.academicCalendarEvent.findMany({ where: { organizationId: user.organizationId }, orderBy: { startDate: "asc" } }),
    ])
    const active = semesters.find((s) => s.isActive) ?? null
    // Exams are trimester-scoped: only the active trimester's exam routine is
    // relevant (the next trimester starts clean).
    const examRoutines = await prisma.examRoutine.findMany({
      where: { userId: user.id, ...(active ? { semesterId: active.id } : {}) },
      orderBy: [{ date: "asc" }, { day: "asc" }],
    })
    res.json({
      activeSemester: active ? serializeSemester(active) : null,
      semesters: semesters.map(serializeSemester),
      events: events.map(serializeEvent),
      myExams: examRoutines.map((e) => ({
        id: e.id,
        course: e.course,
        examType: e.examType,
        date: e.date || "",
        day: e.day,
        startTime: e.startTime,
        endTime: e.endTime,
        room: e.room || "",
      })),
      canManage: canManageCalendar(user),
    })
  } catch (e) { next(e) }
}

export async function createTrimester(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can configure trimesters")
    const { name, startDate, endDate, routineDeadline } = req.body
    if (!name || !startDate || !endDate) throw new ValidationError("Trimester name, start and end date are required")

    const start = new Date(startDate)
    const end = new Date(endDate)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new ValidationError("Invalid trimester dates")
    if (end <= start) throw new ValidationError("Trimester end date must be after the start date")

    await prisma.semester.updateMany({ where: { organizationId: user.organizationId, isActive: true }, data: { isActive: false } })
    const semester = await prisma.semester.create({
      data: {
        organizationId: user.organizationId,
        name: String(name).trim(),
        startDate: start,
        endDate: end,
        routineDeadline: routineDeadline ? new Date(routineDeadline) : end,
        isActive: true,
      },
    })
    // Automatically schedule the academic calendar for the new trimester.
    await seedCalendarForSemester(user.organizationId, semester)
    res.status(201).json(serializeSemester(semester))
  } catch (e) { next(e) }
}

export async function activateTrimester(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can configure trimesters")
    const id = String(req.params.id)
    const semester = await prisma.semester.findFirst({ where: { id, organizationId: user.organizationId } })
    if (!semester) throw new NotFoundError("Trimester not found")

    await prisma.semester.updateMany({ where: { organizationId: user.organizationId, isActive: true }, data: { isActive: false } })
    const updated = await prisma.semester.update({ where: { id }, data: { isActive: true } })
    res.json(serializeSemester(updated))
  } catch (e) { next(e) }
}

export async function updateSemester(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can configure trimesters")
    const id = String(req.params.id)
    const semester = await prisma.semester.findFirst({ where: { id, organizationId: user.organizationId } })
    if (!semester) throw new NotFoundError("Trimester not found")
    const { name, startDate, endDate, routineDeadline } = req.body
    const updated = await prisma.semester.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: String(name).trim() } : {}),
        ...(startDate ? { startDate: new Date(startDate) } : {}),
        ...(endDate ? { endDate: new Date(endDate) } : {}),
        ...(routineDeadline ? { routineDeadline: new Date(routineDeadline) } : {}),
      },
    })
    res.json(serializeSemester(updated))
  } catch (e) { next(e) }
}

export async function createAcademicEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can update the academic calendar")
    const title = String(req.body.title || "").trim()
    const startDate = String(req.body.startDate || "").trim()
    const endDate = String(req.body.endDate || startDate).trim()
    if (!title) throw new ValidationError("Event title is required")
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new ValidationError("Start date must be YYYY-MM-DD")
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) throw new ValidationError("End date must be YYYY-MM-DD")

    const active = await prisma.semester.findFirst({ where: { organizationId: user.organizationId, isActive: true } })
    const created = await prisma.academicCalendarEvent.create({
      data: {
        organizationId: user.organizationId,
        semesterId: active?.id ?? null,
        title,
        description: req.body.description ? String(req.body.description) : null,
        category: String(req.body.category || "ACADEMIC").toUpperCase(),
        startDate,
        endDate,
        startTime: req.body.startTime ? String(req.body.startTime) : null,
        endTime: req.body.endTime ? String(req.body.endTime) : null,
      },
    })
    res.status(201).json(serializeEvent(created))
  } catch (e) { next(e) }
}

export async function updateAcademicEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can update the academic calendar")
    const id = String(req.params.id)
    const existing = await prisma.academicCalendarEvent.findUnique({ where: { id } })
    if (!existing || existing.organizationId !== user.organizationId) throw new NotFoundError("Calendar event not found")
    const { title, description, category, startDate, endDate, startTime, endTime } = req.body
    const updated = await prisma.academicCalendarEvent.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: String(title).trim() } : {}),
        ...(description !== undefined ? { description: String(description).trim() || null } : {}),
        ...(category !== undefined ? { category: String(category).toUpperCase() } : {}),
        ...(startDate !== undefined ? { startDate: String(startDate) } : {}),
        ...(endDate !== undefined ? { endDate: String(endDate) } : {}),
        ...(startTime !== undefined ? { startTime: String(startTime) || null } : {}),
        ...(endTime !== undefined ? { endTime: String(endTime) || null } : {}),
      },
    })
    res.json(serializeEvent(updated))
  } catch (e) { next(e) }
}

export async function deleteAcademicEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can update the academic calendar")
    const id = String(req.params.id)
    const existing = await prisma.academicCalendarEvent.findUnique({ where: { id } })
    if (!existing || existing.organizationId !== user.organizationId) throw new NotFoundError("Calendar event not found")
    await prisma.academicCalendarEvent.delete({ where: { id } })
    res.json({ ok: true })
  } catch (e) { next(e) }
}

// Standard trimester calendar derived from the semester dates. Runs
// automatically when a trimester is created and on demand from the dev console.
async function seedCalendarForSemester(organizationId: string, semester: { id: string; name: string; startDate: Date; endDate: Date; routineDeadline: Date }) {
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  const span = semester.endDate.getTime() - semester.startDate.getTime()
  const at = (ratio: number) => fmt(new Date(semester.startDate.getTime() + span * ratio))
  const midStart = at(0.45)
  const midEnd = at(0.52)

  await prisma.academicCalendarEvent.deleteMany({
    where: { organizationId, semesterId: semester.id, category: { in: ["TRIMESTER", "EXAM", "DEADLINE"] } },
  })

  return prisma.$transaction([
    prisma.academicCalendarEvent.create({ data: { organizationId, semesterId: semester.id, title: `${semester.name} starts`, category: "TRIMESTER", startDate: fmt(semester.startDate), endDate: fmt(semester.startDate) } }),
    prisma.academicCalendarEvent.create({ data: { organizationId, semesterId: semester.id, title: "Midterm exams", category: "EXAM", startDate: midStart, endDate: midEnd } }),
    prisma.academicCalendarEvent.create({ data: { organizationId, semesterId: semester.id, title: `${semester.name} ends`, category: "TRIMESTER", startDate: fmt(semester.endDate), endDate: fmt(semester.endDate) } }),
    prisma.academicCalendarEvent.create({ data: { organizationId, semesterId: semester.id, title: "Routine upload deadline", category: "DEADLINE", startDate: fmt(semester.routineDeadline), endDate: fmt(semester.routineDeadline) } }),
  ])
}

// Builds the standard trimester calendar (start, midterm, final, deadline)
// from the active semester so the calendar is never empty.
export async function autoScheduleAcademicCalendar(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can update the academic calendar")
    const semester = await prisma.semester.findFirst({ where: { organizationId: user.organizationId, isActive: true } })
    if (!semester) throw new ValidationError("Set an active trimester first")

    const created = await seedCalendarForSemester(user.organizationId, semester)
    res.status(201).json(created.map(serializeEvent))
  } catch (e) { next(e) }
}

function normalizeCourse(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()
}

function courseMatchScore(examCourse: string, routineCourse: string): number {
  const a = normalizeCourse(examCourse)
  const b = normalizeCourse(routineCourse)
  if (!a || !b) return 0
  if (a === b) return 3
  const tokensA = new Set(a.split(" ").filter((t) => t.length > 2))
  const tokensB = b.split(" ").filter((t) => t.length > 2)
  if (tokensB.length > 0) {
    const overlap = tokensB.filter((t) => tokensA.has(t)).length / tokensB.length
    if (overlap >= 0.6) return 2
  }
  if (a.includes(b) || b.includes(a)) return 1
  return 0
}

// Developer uploads the midterm exam routine Excel. Each row is matched to the
// members who actually take that course (from their class routines), unless the
// sheet names a specific student. Rows become ExamRoutine entries for the active
// trimester, so they flow into availability, heatmaps and the Scheduler.
export async function uploadExamRoutine(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (!canManageCalendar(user)) throw new ForbiddenError("Only the Developer / Organization Owner can upload exam routines")
    if (!req.file) throw new ValidationError("Spreadsheet file is required")
    const examType = String(req.body.examType || "MIDTERM").toUpperCase()

    let semester = await prisma.semester.findFirst({ where: { organizationId: user.organizationId, isActive: true } })
    if (!semester) {
      const now = new Date()
      const end = new Date(now)
      end.setMonth(end.getMonth() + 4)
      semester = await prisma.semester.create({
        data: { organizationId: user.organizationId, name: "Current Trimester", startDate: now, endDate: end, routineDeadline: end, isActive: true },
      })
    }

    const parsed = parseExamExcel(req.file.buffer)
    if (parsed.length === 0) {
      throw new ValidationError("Could not read exam rows. Use columns like Course, Date, Day, Time, Room.")
    }

    const users = await prisma.user.findMany({
      where: { organizationId: user.organizationId, onboardingCompleted: true, role: { not: Role.DEV } },
      include: {
        routines: { where: { semesterId: semester.id } },
        subteams: true,
      },
    })

    await prisma.examRoutine.deleteMany({ where: { semesterId: semester.id, examType } })

    let inserted = 0
    const touchedUsers = new Set<string>()
    const unmatched: string[] = []

    for (const row of parsed) {
      const day = row.day
      if (!day) { unmatched.push(`${row.course} (no day/date)`); continue }

      const targets = row.studentKey
        ? users.filter((u) => {
            const key = row.studentKey!.toLowerCase()
            return (
              u.universityId?.toLowerCase() === key ||
              u.email.toLowerCase() === key ||
              u.universityEmail?.toLowerCase() === key ||
              u.name.toLowerCase() === key
            )
          })
        : (() => {
            // Prefer exact / strong course matches; only fall back to a loose
            // substring match when nobody matches better.
            const scored = users.map((u) => ({
              u,
              score: u.routines.reduce((best, r) => Math.max(best, courseMatchScore(row.course, r.course)), 0),
            }))
            const best = scored.reduce((max, s) => Math.max(max, s.score), 0)
            return best > 0 ? scored.filter((s) => s.score === best).map((s) => s.u) : []
          })()

      if (targets.length === 0) { unmatched.push(row.course); continue }

      for (const target of targets) {
        await prisma.examRoutine.create({
          data: {
            userId: target.id,
            semesterId: semester.id,
            examType,
            course: row.course,
            date: row.date,
            day,
            startTime: row.startTime,
            endTime: row.endTime,
            room: row.room || null,
          },
        })
        inserted++
        touchedUsers.add(target.id)
      }
    }

    for (const userId of touchedUsers) {
      const person = users.find((u) => u.id === userId)
      await createNotification(
        userId,
        "exam_routine",
        `${examType === "FINAL" ? "Final" : "Midterm"} exam routine published`,
        `Your exam schedule for ${semester.name} is now live${person ? "" : ""}. Check My Space → Calendar and your profile for busy times.`,
      )
    }

    res.json({
      message: `Exam routine imported: ${inserted} exam slot${inserted === 1 ? "" : "s"} across ${touchedUsers.size} member${touchedUsers.size === 1 ? "" : "s"}.`,
      inserted,
      members: touchedUsers.size,
      unmatched,
    })
  } catch (e) { next(e) }
}

export async function getMyExams(req: Request, res: Response, next: NextFunction) {
  try {
    const exams = await prisma.examRoutine.findMany({ where: { userId: req.user!.id }, orderBy: [{ date: "asc" }, { day: "asc" }] })
    res.json(exams.map((e) => ({
      id: e.id, course: e.course, examType: e.examType, date: e.date || "", day: e.day,
      startTime: e.startTime, endTime: e.endTime, room: e.room || "",
    })))
  } catch (e) { next(e) }
}
