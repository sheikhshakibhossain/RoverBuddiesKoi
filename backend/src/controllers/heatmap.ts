import { Request, Response, NextFunction } from "express"
import { prisma } from "../db.js"
import { calculateAvailability, isFreeDuringInterval } from "../services/availability.js"
import { DayOfWeek } from "@prisma/client"
import { ForbiddenError, ValidationError } from "../utils/errors.js"
import { isOwnerLike } from "../services/scope.js"

const DAYS: DayOfWeek[] = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"]
const HOURS = [
  "08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00",
  "15:00", "16:00", "17:00", "18:00", "19:00", "20:00",
]

// ─── Core computation ────────────────────────────────────────────────────────

async function computeHeatmapMatrix(organizationId: string) {
  // Pre-fetch all teams and subteams in the organization so empty teams/subteams are fully structured
  const allTeams = await prisma.team.findMany({
    where: { organizationId },
    include: { subteams: true },
  })

  const activeSemester = await prisma.semester.findFirst({
    where: { organizationId, isActive: true },
    select: { id: true },
  })
  const termFilter = activeSemester ? { where: { semesterId: activeSemester.id } } : true

  const users = await prisma.user.findMany({
    where: { organizationId, role: { not: "DEV" } },
    include: {
      team: true,
      subteams: { include: { subteam: { include: { team: true } } } },
      routines: termFilter,
      examRoutines: termFilter,
    },
  })

  // Build team-level matrix: team → day → hour → {free, total, pct}
  const teamMatrix: Record<string, Record<string, Record<string, { free: number; total: number; pct: number }>>> = {}
  // Build subteam-level matrix: team → subteam → day → hour → {free, total, pct}
  const subteamMatrix: Record<string, Record<string, Record<string, Record<string, { free: number; total: number; pct: number }>>>> = {}
  // Totals
  const teamTotals: Record<string, number> = {}
  const subteamTotals: Record<string, Record<string, number>> = {}

  // Initialize for all known teams & subteams
  for (const t of allTeams) {
    teamMatrix[t.name] = {}
    teamTotals[t.name] = 0
    subteamMatrix[t.name] = {}
    subteamTotals[t.name] = {}

    for (const d of DAYS) {
      teamMatrix[t.name][d] = {}
      for (const h of HOURS) {
        teamMatrix[t.name][d][h] = { free: 0, total: 0, pct: 0 }
      }
    }

    for (const st of t.subteams) {
      subteamMatrix[t.name][st.name] = {}
      subteamTotals[t.name][st.name] = 0
      for (const d of DAYS) {
        subteamMatrix[t.name][st.name][d] = {}
        for (const h of HOURS) {
          subteamMatrix[t.name][st.name][d][h] = { free: 0, total: 0, pct: 0 }
        }
      }
    }
  }

  for (const u of users) {
    const teamName = u.team?.name
    if (!teamName) continue

    // If team wasn't initialized
    if (!teamMatrix[teamName]) {
      teamMatrix[teamName] = {}
      teamTotals[teamName] = 0
      subteamMatrix[teamName] = {}
      subteamTotals[teamName] = {}
      for (const d of DAYS) {
        teamMatrix[teamName][d] = {}
        for (const h of HOURS) teamMatrix[teamName][d][h] = { free: 0, total: 0, pct: 0 }
      }
    }
    teamTotals[teamName]++

    // Init subteam matrices
    for (const us of u.subteams) {
      const subName = us.subteam.name
      if (!subteamMatrix[teamName][subName]) {
        subteamMatrix[teamName][subName] = {}
        subteamTotals[teamName][subName] = 0
        for (const d of DAYS) {
          subteamMatrix[teamName][subName][d] = {}
          for (const h of HOURS) subteamMatrix[teamName][subName][d][h] = { free: 0, total: 0, pct: 0 }
        }
      }
      subteamTotals[teamName][subName]++
    }

    const schedule = [
      ...u.routines.map((r) => ({
        day: r.day,
        startTime: r.startTime,
        endTime: r.endTime,
        course: r.course,
        room: r.room,
      })),
      ...u.examRoutines.map((e) => ({
        day: e.day,
        startTime: e.startTime,
        endTime: e.endTime,
        course: `[${e.examType}] ${e.course}`,
        room: e.room,
      })),
    ]

    for (const day of DAYS) {
      for (const hour of HOURS) {
        const avail = calculateAvailability(schedule, day, hour)
        const isFree = avail.status === "free"

        // Increment team counters
        teamMatrix[teamName][day][hour].total++
        if (isFree) teamMatrix[teamName][day][hour].free++

        // Increment subteam counters
        for (const us of u.subteams) {
          const subName = us.subteam.name
          if (subteamMatrix[teamName]?.[subName]?.[day]?.[hour]) {
            subteamMatrix[teamName][subName][day][hour].total++
            if (isFree) subteamMatrix[teamName][subName][day][hour].free++
          }
        }
      }
    }
  }

  // Compute percentages
  for (const team in teamMatrix) {
    for (const day of DAYS) {
      for (const hour of HOURS) {
        const cell = teamMatrix[team][day][hour]
        cell.pct = cell.total > 0 ? Math.round((cell.free / cell.total) * 100) : 0
      }
    }
  }
  for (const team in subteamMatrix) {
    for (const sub in subteamMatrix[team]) {
      for (const day of DAYS) {
        for (const hour of HOURS) {
          const cell = subteamMatrix[team][sub][day][hour]
          cell.pct = cell.total > 0 ? Math.round((cell.free / cell.total) * 100) : 0
        }
      }
    }
  }

  return { days: DAYS, hours: HOURS, teamMatrix, subteamMatrix, teamTotals, subteamTotals }
}

// ─── Scope helpers ───────────────────────────────────────────────────────────

// Members only see their own team. Owners, team managers and subteam managers see every team.
async function ownTeamNamesFor(user: { role: string; teamId: string | null }): Promise<string[] | null> {
  if (!isOwnerLike(user.role)) return null
  if (!user.teamId) return []
  const team = await prisma.team.findUnique({ where: { id: user.teamId } })
  return team ? [team.name] : []
}

function restrictToTeams(data: any, allowed: string[]) {
  const keep = (obj: Record<string, any> | undefined) =>
    Object.fromEntries(Object.entries(obj ?? {}).filter(([k]) => allowed.includes(k)))
  return {
    teamMatrix: keep(data.teamMatrix),
    subteamMatrix: keep(data.subteamMatrix),
    teamTotals: keep(data.teamTotals),
    subteamTotals: keep(data.subteamTotals),
  }
}

// ─── Live heatmap endpoint ────────────────────────────────────────────────────

export async function getHeatmap(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const data = await computeHeatmapMatrix(currentUser.organizationId)
    const allowed = await ownTeamNamesFor(currentUser)
    const scoped = allowed ? { ...data, ...restrictToTeams(data, allowed) } : data

    res.json({ ...scoped, computedAt: new Date().toISOString() })
  } catch (error) {
    next(error)
  }
}

// ─── Member-level availability (per member × day × hour) ─────────────────────

const CELLS = DAYS.length * HOURS.length

function addOneHour(hour: string): string {
  return `${String(Number(hour.slice(0, 2)) + 1).padStart(2, "0")}:00`
}

interface MemberRow {
  id: string
  name: string
  initials: string
  teamId: string
  team: string
  subteamIds: string[]
  subteams: string[]
  routined: boolean
  grid: number[] // per cell: 1 free for the full hour, 0 busy, -1 no routine uploaded
}

function aggregateRows(rows: MemberRow[]) {
  const routined = rows.filter((r) => r.routined)
  const cellFree = new Array(CELLS).fill(0)
  for (const r of routined) {
    for (let i = 0; i < CELLS; i++) if (r.grid[i] === 1) cellFree[i]++
  }
  const available = cellFree.reduce((sum, n) => sum + n, 0)
  const totalCells = routined.length * CELLS
  const slots = cellFree.map((free, i) => ({
    day: DAYS[Math.floor(i / HOURS.length)],
    hour: HOURS[i % HOURS.length],
    free,
    total: routined.length,
    pct: routined.length ? Math.round((free / routined.length) * 100) : 0,
  }))
  const bestSlots = [...slots]
    .filter((s) => s.total > 0)
    .sort((a, b) => b.pct - a.pct || b.free - a.free)
    .slice(0, 5)

  return {
    members: rows.length,
    routined: routined.length,
    missingRoutine: rows.length - routined.length,
    available,
    totalCells,
    avgPct: totalCells ? Math.round((available / totalCells) * 100) : 0,
    bestSlot: bestSlots[0] ?? null,
    bestSlots,
    slots,
  }
}

export async function getMemberHeatmap(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const isMember = !isOwnerLike(currentUser.role)

    const teams = await prisma.team.findMany({
      where: { organizationId: currentUser.organizationId },
      include: { subteams: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    })
    // Team isolation: only the owner sees every team's data
    const visibleTeams = isOwnerLike(currentUser.role) ? teams : teams.filter((t) => t.id === currentUser.teamId)
    const visibleTeamIds = visibleTeams.map((t) => t.id)

    // Scope selection: subteam managers default to their own team unless they pick another
    const requestedTeam = typeof req.query.team === "string" && req.query.team !== "all" ? req.query.team : null
    const requestedSub = typeof req.query.subteam === "string" && req.query.subteam !== "all" ? req.query.subteam : null
    const ownTeam = currentUser.teamId && visibleTeamIds.includes(currentUser.teamId) ? currentUser.teamId : visibleTeamIds[0] ?? null
    const defaultTeam = (req.query.team === undefined || req.query.team === "all") && !requestedSub ? ownTeam : null
    const teamPick = requestedTeam ?? defaultTeam

    if (teamPick && !visibleTeamIds.includes(teamPick)) throw new ForbiddenError("You cannot view this team")

    let subteamPick: string | null = null
    let focusTeamId: string | null = teamPick
    if (requestedSub) {
      const sub = visibleTeams.flatMap((t) => t.subteams.map((st) => ({ ...st, teamId: t.id }))).find((st) => st.id === requestedSub)
      if (!sub) throw new ForbiddenError("You cannot view this subteam")
      if (teamPick && sub.teamId !== teamPick) throw new ValidationError("Subteam does not belong to the selected team")
      subteamPick = sub.id
      focusTeamId = sub.teamId
    }

    const activeSemester = await prisma.semester.findFirst({
      where: { organizationId: currentUser.organizationId, isActive: true },
      select: { id: true },
    })
    const termFilter = activeSemester ? { where: { semesterId: activeSemester.id } } : true
    const users = await prisma.user.findMany({
      where: { organizationId: currentUser.organizationId, teamId: { in: visibleTeamIds }, role: { not: "DEV" } },
      include: { team: true, subteams: { include: { subteam: true } }, routines: termFilter, examRoutines: termFilter },
      orderBy: { name: "asc" },
    })

    const rowsAll: MemberRow[] = users.map((u) => {
      const schedule = [
        ...u.routines.map((r) => ({
          day: r.day,
          startTime: r.startTime,
          endTime: r.endTime,
          course: r.course,
          room: r.room,
        })),
        ...u.examRoutines.map((e) => ({
          day: e.day,
          startTime: e.startTime,
          endTime: e.endTime,
          course: `[${e.examType}] ${e.course}`,
          room: e.room,
        })),
      ]
      const routined = schedule.length > 0
      const grid = routined
        ? DAYS.flatMap((d) => HOURS.map((h) => (isFreeDuringInterval(schedule, d, h, addOneHour(h)).isFree ? 1 : 0)))
        : new Array(CELLS).fill(-1)
      return {
        id: u.id,
        name: u.name,
        initials: u.initials || u.name.slice(0, 2).toUpperCase(),
        teamId: u.teamId ?? "",
        team: u.team?.name ?? "",
        subteamIds: u.subteams.map((st) => st.subteamId),
        subteams: u.subteams.map((st) => st.subteam.name),
        routined,
        grid,
      }
    })

    const scopedRows = rowsAll.filter((r) => {
      if (focusTeamId && r.teamId !== focusTeamId) return false
      if (subteamPick && !r.subteamIds.includes(subteamPick)) return false
      return true
    })

    const teamStats = visibleTeams.map((t) => {
      const rows = rowsAll.filter((r) => r.teamId === t.id)
      const { slots: _slots, bestSlots: _best, ...stats } = aggregateRows(rows)
      return {
        teamId: t.id,
        team: t.name,
        ...stats,
        subteams: t.subteams.map((st) => {
          const subRows = rows.filter((r) => r.subteamIds.includes(st.id))
          const { slots: _s, bestSlots: _b, ...subStats } = aggregateRows(subRows)
          return { subteamId: st.id, name: st.name, ...subStats }
        }),
      }
    })

    res.json({
      days: DAYS,
      hours: HOURS,
      canViewAll: !isMember,
      teams: visibleTeams.map((t) => ({
        id: t.id,
        name: t.name,
        subteams: t.subteams.map((st) => ({ id: st.id, name: st.name })),
      })),
      scope: { teamId: focusTeamId, subteamId: subteamPick },
      summary: aggregateRows(scopedRows),
      members: scopedRows.map(({ teamId: _t, subteamIds: _s, ...rest }) => rest),
      teamStats,
      computedAt: new Date().toISOString(),
    })
  } catch (error) {
    next(error)
  }
}

// ─── Compute + store snapshot ─────────────────────────────────────────────────

export async function computeSnapshot(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    if (!isOwnerLike(currentUser.role)) {
      return res.status(403).json({ error: "Only Org Owner can trigger snapshots" })
    }
    const data = await computeHeatmapMatrix(currentUser.organizationId)
    await prisma.heatmapSnapshot.create({
      data: {
        organizationId: currentUser.organizationId,
        matrix: data as any,
      },
    })
    res.json({ message: "Snapshot computed and stored", computedAt: new Date().toISOString() })
  } catch (error) {
    next(error)
  }
}

// ─── Cron endpoint (called every 12 hrs by Vercel cron / external scheduler) ──

export async function cronComputeAllSnapshots(req: Request, res: Response, next: NextFunction) {
  try {
    // Secret key guard
    const secret = req.headers["x-cron-secret"] || req.query["secret"]
    if (secret !== (process.env.CRON_SECRET || "roverbuddies-cron-2026")) {
      return res.status(401).json({ error: "Unauthorized" })
    }

    const orgs = await prisma.organization.findMany()
    const results: string[] = []

    for (const org of orgs) {
      const data = await computeHeatmapMatrix(org.id)
      await prisma.heatmapSnapshot.create({
        data: { organizationId: org.id, matrix: data as any },
      })
      results.push(org.id)
    }

    // Keep only last 14 snapshots per org (7 days × 2 per day)
    for (const org of orgs) {
      const snapshots = await prisma.heatmapSnapshot.findMany({
        where: { organizationId: org.id },
        orderBy: { computedAt: "desc" },
        select: { id: true },
      })
      if (snapshots.length > 14) {
        const toDelete = snapshots.slice(14).map((s) => s.id)
        await prisma.heatmapSnapshot.deleteMany({ where: { id: { in: toDelete } } })
      }
    }

    res.json({ message: "Snapshots computed", orgs: results, at: new Date().toISOString() })
  } catch (error) {
    next(error)
  }
}

// ─── Get snapshot history ─────────────────────────────────────────────────────

export async function getSnapshots(req: Request, res: Response, next: NextFunction) {
  try {
    const currentUser = req.user!
    const snapshots = await prisma.heatmapSnapshot.findMany({
      where: { organizationId: currentUser.organizationId },
      orderBy: { computedAt: "desc" },
      take: 14,
      select: {
        id: true,
        computedAt: true,
        matrix: true,
      },
    })
    const allowed = await ownTeamNamesFor(currentUser)
    res.json(allowed ? snapshots.map((snap) => ({ ...snap, matrix: { ...(snap.matrix as any), ...restrictToTeams(snap.matrix, allowed) } })) : snapshots)
  } catch (error) {
    next(error)
  }
}
