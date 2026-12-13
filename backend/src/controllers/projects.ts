import { Request, Response, NextFunction } from "express"
import { prisma } from "../db.js"
import { notifyTaskEvent } from "../services/notifications.js"
import { NotFoundError, ForbiddenError, ValidationError } from "../utils/errors.js"
import { Role } from "@prisma/client"
import { isOwnerLike } from "../services/scope.js"

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isManager(role: Role): boolean {
  return isOwnerLike(role) || role === Role.TEAM_MANAGER
}

type CurrentUser = NonNullable<Request["user"]>

function uniqueStrings(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  return Array.from(new Set(
    values
      .filter((v): v is string => typeof v === "string")
      .map((v) => v.trim())
      .filter((v) => v.length > 0),
  ))
}

// Multi-assignee fields are the source of truth. The legacy single columns are
// kept in sync for older code paths and for rows created before the migration.
function assigneeIdsOf(task: any): string[] {
  const ids = uniqueStrings(task.assigneeIds)
  if (ids.length > 0) return ids
  return typeof task.assigneeId === "string" && task.assigneeId ? [task.assigneeId] : []
}

function assignedSubteamIdsOf(task: any): string[] {
  const ids = uniqueStrings(task.assignedSubteamIds)
  if (ids.length > 0) return ids
  return typeof task.assignedSubteamId === "string" && task.assignedSubteamId ? [task.assignedSubteamId] : []
}

// Subteams a task must stay attached to when a subteam manager edits it.
// Legacy rows may only carry the owning subteam, so fall back to that.
function taskSubteamScope(task: any): string[] {
  const assigned = assignedSubteamIdsOf(task)
  if (assigned.length > 0) return assigned
  return task.subteamId ? [task.subteamId] : []
}

// Teams a task belongs to: its owning team, the project's team, and every
// team that owns one of the subteams the task was assigned to.
function taskTeamIds(task: any, names: Awaited<ReturnType<typeof loadNames>>): Set<string> {
  const teamIds = new Set<string>()
  if (task.teamId) teamIds.add(task.teamId)
  if (task.project?.teamId) teamIds.add(task.project.teamId)
  for (const subteamId of assignedSubteamIdsOf(task)) {
    const subteam = names.subteams.get(subteamId)
    if (subteam?.teamId) teamIds.add(subteam.teamId)
  }
  return teamIds
}

// Who may edit, delete, assign and change status of a task
function canManageTask(user: CurrentUser, task: any, names: Awaited<ReturnType<typeof loadNames>>): boolean {
  if (isOwnerLike(user.role)) return true
  if (user.role === Role.TEAM_MANAGER) return !!user.teamId && taskTeamIds(task, names).has(user.teamId)
  if (user.role === Role.SUBTEAM_MANAGER) {
    // Subteam managers can manage any task visible to them
    return true
  }
  return false
}

// Status can also be changed by any assignee and by the subteam a task was assigned to
function canChangeStatus(user: CurrentUser, task: any, names: Awaited<ReturnType<typeof loadNames>>): boolean {
  if (canManageTask(user, task, names)) return true
  if (assigneeIdsOf(task).includes(user.id)) return true
  if (user.role === Role.SUBTEAM_MANAGER) {
    // Subteam managers can change status of any task visible to them
    return true
  }
  return false
}

// Visibility: owner sees everything, team manager sees the whole team.
// Subteam managers see tasks routed to their subteams so they can reassign
// them. Regular members only see tasks assigned to them specifically; a task
// that is only assigned to a subteam stays with that subteam's manager until a
// person is chosen. Tasks with specific assignees are still visible to the
// whole assigned subteam.
function canSeeTask(user: CurrentUser, task: any, names: Awaited<ReturnType<typeof loadNames>>): boolean {
  if (isOwnerLike(user.role)) return true
  if (user.role === Role.TEAM_MANAGER) return !!user.teamId && taskTeamIds(task, names).has(user.teamId)

  const assigneeIds = assigneeIdsOf(task)
  if (assigneeIds.includes(user.id)) return true

  const subteamIds = [...assignedSubteamIdsOf(task), ...(task.subteamId ? [task.subteamId] : [])]
  const inSubteamScope = user.subteamIds.length === 0
    ? !!task.subteamId
    : subteamIds.some((id) => user.subteamIds.includes(id))

  // Subteam managers always see their subteam's work (assigned or not).
  if (user.role === Role.SUBTEAM_MANAGER && inSubteamScope) return true
  // Once specific people are chosen, their subteam can see the task too.
  if (assigneeIds.length > 0 && inSubteamScope) return true

  // Legacy/seeded tasks carry only the assignee's name
  if (assigneeIds.length === 0 && task.assigneeLabel === user.name) return true
  return false
}

function serializeProject(p: any) {
  return {
    id: p.id,
    name: p.name,
    description: p.description ?? "",
    color: p.color,
    organizationId: p.organizationId,
    teamId: p.teamId ?? null,
    createdById: p.createdById,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  }
}

async function loadNames(organizationId: string) {
  const [teams, subteams, members] = await Promise.all([
    prisma.team.findMany({ where: { organizationId }, select: { id: true, name: true } }),
    prisma.subteam.findMany({ where: { team: { organizationId } }, select: { id: true, name: true, teamId: true } }),
    prisma.user.findMany({
      where: { organizationId, onboardingCompleted: true, role: { not: Role.DEV } },
      select: { id: true, name: true },
    }),
  ])
  return {
    teams: new Map(teams.map((t) => [t.id, t.name])),
    subteams: new Map(subteams.map((st) => [st.id, { name: st.name, teamId: st.teamId }])),
    members: new Map(members.map((m) => [m.id, m.name])),
  }
}

const TASK_INCLUDE = {
  createdBy: { select: { id: true, name: true, initials: true, role: true } },
  assignee:  { select: { id: true, name: true, initials: true, role: true } },
  project:   { select: { teamId: true, organizationId: true } },
} as const

function serializeTask(t: any, user: CurrentUser, names: Awaited<ReturnType<typeof loadNames>>) {
  const teamId = t.teamId ?? t.project?.teamId ?? null
  const subteam = t.subteamId ? names.subteams.get(t.subteamId) : undefined

  const assigneeIds = assigneeIdsOf(t)
  const assigneeNames = assigneeIds
    .map((id) => names.members.get(id) ?? (t.assignee?.id === id ? t.assignee.name : ""))
    .filter(Boolean)
  const assignedSubteamIds = assignedSubteamIdsOf(t)
  const assignedSubteamNames = assignedSubteamIds
    .map((id) => names.subteams.get(id)?.name ?? "")
    .filter(Boolean)

  const assigneeLabel = assigneeNames.length > 0
    ? assigneeNames.join(", ")
    : assignedSubteamNames.length === 1
      ? `${assignedSubteamNames[0]} team`
      : assignedSubteamNames.length > 1
        ? `${assignedSubteamNames.join(", ")} teams`
        : (t.assigneeLabel ?? "Unassigned")

  return {
    id: t.id,
    projectId: t.projectId,
    title: t.title,
    description: t.description ?? "",
    status: t.status,
    priority: t.priority,
    assigneeId: assigneeIds[0] ?? null,
    assigneeIds,
    assigneeNames,
    assigneeLabel,
    assignedSubteamId: assignedSubteamIds[0] ?? null,
    assignedSubteamIds,
    assignedSubteamNames,
    assignedSubteamName: assignedSubteamNames[0] ?? null,
    teamId,
    teamName: teamId ? names.teams.get(teamId) ?? "" : "",
    subteamId: t.subteamId ?? null,
    subteamName: subteam?.name ?? "",
    due: t.due ?? "",
    tags: t.tags ?? [],
    createdById: t.createdById,
    createdByName: t.createdBy?.role === "DEV" ? "System" : t.createdBy?.name ?? "",
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    permissions: {
      canManage: canManageTask(user, t, names),
      canChangeStatus: canChangeStatus(user, t, names),
    },
  }
}

// ─── Auto-seed default projects and tasks if empty ───────────────────────────
async function ensureDefaultProjectsAndTasks(user: NonNullable<Request["user"]>) {
  const existingCount = await prisma.project.count({
    where: { organizationId: user.organizationId },
  })

  if (existingCount === 0) {
    const p1 = await prisma.project.create({
      data: {
        organizationId: user.organizationId,
        teamId: user.teamId,
        name: "Rover Control System",
        description: "Core telemetry, obstacle avoidance, and navigation modules",
        color: "#6366f1",
        createdById: user.id,
      },
    })
    const p2 = await prisma.project.create({
      data: {
        organizationId: user.organizationId,
        teamId: user.teamId,
        name: "Hardware Integration",
        description: "PCB design, power distribution, and mechanical assembly",
        color: "#f59e0b",
        createdById: user.id,
      },
    })

    await prisma.task.createMany({
      data: [
        {
          projectId: p1.id,
          title: "Autonomous Navigation Module",
          description: "Implement obstacle avoidance using LiDAR sensor and ROS2 pipelines",
          status: "In Progress",
          priority: "High",
          assigneeLabel: user.name || "Software Lead",
          due: "Aug 15",
          tags: ["ROS2", "Python", "LiDAR"],
          createdById: user.id,
        },
        {
          projectId: p2.id,
          title: "PCB Power Distribution Rail",
          description: "Design 12V / 5V dual rail step-down buck converter",
          status: "To Do",
          priority: "Critical",
          assigneeLabel: "Electrical Team",
          due: "Aug 20",
          tags: ["PCB", "KiCad", "Power"],
          createdById: user.id,
        },
        {
          projectId: p2.id,
          title: "Chassis Stress Simulation",
          description: "Run FEA load analysis on rover chassis joints",
          status: "Completed",
          priority: "Medium",
          assigneeLabel: "Mechanical Team",
          due: "Aug 02",
          tags: ["CAD", "FEA"],
          createdById: user.id,
        },
        {
          projectId: p1.id,
          title: "Real-Time Telemetry Stream",
          description: "Stream live IMU and motor velocity over WebSocket to frontend dashboard",
          status: "To Do",
          priority: "High",
          assigneeLabel: user.name || "Lead Dev",
          due: "Aug 28",
          tags: ["WebSocket", "Node.js"],
          createdById: user.id,
        },
        {
          projectId: p1.id,
          title: "Unit Tests for Path Planner",
          description: "Write comprehensive pytest suite for Dijkstra and A* path algorithms",
          status: "Backlog",
          priority: "Low",
          assigneeLabel: "QA Team",
          due: "Sep 05",
          tags: ["pytest", "Testing"],
          createdById: user.id,
        },
      ],
    })
  }
}

// ─── Project CRUD ─────────────────────────────────────────────────────────────

export async function getProjects(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    await ensureDefaultProjectsAndTasks(user)
    const projects = await prisma.project.findMany({
      where: isOwnerLike(user.role)
        ? { organizationId: user.organizationId }
        : { organizationId: user.organizationId, OR: [{ teamId: user.teamId ?? "__none__" }, { teamId: null }] },
      orderBy: { createdAt: "asc" },
    })
    res.json(projects.map(serializeProject))
  } catch (err) { next(err) }
}

export async function createProject(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const { name, description, color, teamId } = req.body

    if (!name || typeof name !== "string" || !name.trim()) {
      throw new ValidationError("Project name is required")
    }

    const project = await prisma.project.create({
      data: {
        organizationId: user.organizationId,
        teamId: teamId ?? user.teamId ?? null,
        name: name.trim(),
        description: description?.trim() ?? null,
        color: color ?? "#6366f1",
        createdById: user.id,
      },
    })
    res.status(201).json(serializeProject(project))
  } catch (err) { next(err) }
}

export async function updateProject(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const id = String(req.params.id)
    const { name, description, color } = req.body

    const existing = await prisma.project.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError("Project not found")
    if (existing.organizationId !== user.organizationId) throw new ForbiddenError("Access denied")

    const updated = await prisma.project.update({
      where: { id },
      data: {
        ...(name?.trim()               ? { name: name.trim() }                          : {}),
        ...(description !== undefined  ? { description: description?.trim() ?? null } : {}),
        ...(color                      ? { color }                                       : {}),
      },
    })
    res.json(serializeProject(updated))
  } catch (err) { next(err) }
}

export async function deleteProject(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const id = String(req.params.id)

    const existing = await prisma.project.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError("Project not found")
    if (existing.organizationId !== user.organizationId) throw new ForbiddenError("Access denied")

    await prisma.project.delete({ where: { id } })
    res.json({ message: "Project deleted" })
  } catch (err) { next(err) }
}

// ─── Task assignment rules ───────────────────────────────────────────────────

// People and subteams the current user is allowed to assign work to
export async function getAssignOptions(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const names = await loadNames(user.organizationId)

    const subteamFilter =
      isOwnerLike(user.role) ? {} :
      user.role === Role.TEAM_MANAGER ? { teamId: user.teamId ?? "__none__" } :
      user.role === Role.SUBTEAM_MANAGER ? { id: { in: user.subteamIds.length ? user.subteamIds : ["__none__"] } } :
      { id: "__none__" }

    const membersWhere: any =
      isOwnerLike(user.role) ? { organizationId: user.organizationId } :
      user.role === Role.TEAM_MANAGER ? { organizationId: user.organizationId, teamId: user.teamId ?? "__none__" } :
      user.role === Role.SUBTEAM_MANAGER ? { organizationId: user.organizationId, subteams: { some: { subteamId: { in: user.subteamIds.length ? user.subteamIds : ["__none__"] } } } } :
      null

    const [members, subteams] = await Promise.all([
      membersWhere
        ? prisma.user.findMany({
            where: { ...membersWhere, onboardingCompleted: true, role: { not: Role.DEV } },
            select: { id: true, name: true, teamId: true, subteams: { select: { subteamId: true } } },
            orderBy: { name: "asc" },
          })
        : Promise.resolve([]),
      prisma.subteam.findMany({
        where: { team: { organizationId: user.organizationId }, ...subteamFilter },
        select: { id: true, name: true, teamId: true },
        orderBy: { name: "asc" },
      }),
    ])

    res.json({
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        teamId: m.teamId ?? null,
        subteamIds: m.subteams.map((st) => st.subteamId),
      })),
      subteams: subteams.map((st) => ({
        id: st.id,
        name: st.name,
        teamId: st.teamId,
        teamName: names.teams.get(st.teamId) ?? "",
      })),
      // Subteam managers always work inside their own subteam(s); the UI locks these.
      lockedSubteamIds: user.role === Role.SUBTEAM_MANAGER ? user.subteamIds : [],
    })
  } catch (err) { next(err) }
}

// Accepts either the new array fields or the legacy single-assignment fields.
function readAssignmentInput(body: any): { assigneeIds?: string[]; assignedSubteamIds?: string[] } {
  if (body.assigneeIds !== undefined || body.assignedSubteamIds !== undefined) {
    return {
      assigneeIds: body.assigneeIds !== undefined ? uniqueStrings(body.assigneeIds) : undefined,
      assignedSubteamIds: body.assignedSubteamIds !== undefined ? uniqueStrings(body.assignedSubteamIds) : undefined,
    }
  }
  return {
    assigneeIds: body.assigneeId !== undefined ? uniqueStrings([body.assigneeId]) : undefined,
    assignedSubteamIds: body.assignedSubteamId !== undefined ? uniqueStrings([body.assignedSubteamId]) : undefined,
  }
}

// Validates the people and subteams chosen by the current user and returns the stored values
async function resolveAssignments(
  user: CurrentUser,
  input: { assigneeIds?: string[] | null; assignedSubteamIds?: string[] | null },
  options?: { allowedAssigneeIds?: string[]; lockedSubteamIds?: string[] },
) {
  if (user.role === Role.MEMBER) throw new ForbiddenError("Members cannot assign work")

  const assigneeIds = uniqueStrings(input.assigneeIds ?? [])
  const lockedSubteamIds = options?.lockedSubteamIds
  const assignedSubteamIds = uniqueStrings(
    lockedSubteamIds && lockedSubteamIds.length > 0 ? lockedSubteamIds : input.assignedSubteamIds ?? []
  )
  const allowedExistingAssigneeIds = new Set(options?.allowedAssigneeIds ?? [])

  const [members, subteams] = await Promise.all([
    assigneeIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: assigneeIds } },
          select: { id: true, name: true, organizationId: true, teamId: true, subteams: { select: { subteamId: true } } },
        })
      : Promise.resolve([]),
    assignedSubteamIds.length > 0
      ? prisma.subteam.findMany({
          where: { id: { in: assignedSubteamIds } },
          select: { id: true, name: true, teamId: true, team: { select: { organizationId: true } } },
        })
      : Promise.resolve([]),
  ])

  if (members.length !== assigneeIds.length) throw new ValidationError("One or more assignees were not found")
  if (subteams.length !== assignedSubteamIds.length) throw new ValidationError("One or more subteams were not found")

  for (const m of members) {
    if (m.organizationId !== user.organizationId) throw new ValidationError("Assignee not found")
    if (allowedExistingAssigneeIds.has(m.id)) continue
    if (user.role === Role.TEAM_MANAGER && m.teamId !== user.teamId) {
      throw new ForbiddenError("You can only assign people in your team")
    }
    if (user.role === Role.SUBTEAM_MANAGER && !m.subteams.some((st) => user.subteamIds.includes(st.subteamId))) {
      throw new ForbiddenError("You can only assign people in your subteam")
    }
  }

  for (const st of subteams) {
    if (st.team.organizationId !== user.organizationId) throw new ValidationError("Subteam not found")
    if (lockedSubteamIds && lockedSubteamIds.length > 0) continue
    if (user.role === Role.TEAM_MANAGER && st.teamId !== user.teamId) {
      throw new ForbiddenError("You can only assign work to subteams in your team")
    }
    if (user.role === Role.SUBTEAM_MANAGER && !user.subteamIds.includes(st.id)) {
      throw new ForbiddenError("You can only assign work to your own subteam")
    }
  }

  // Preserve the order the user picked, so the first entry drives the legacy columns
  const nameById = new Map(members.map((m) => [m.id, m.name]))
  const memberById = new Map(members.map((m) => [m.id, m]))
  const orderedAssigneeIds = assigneeIds.filter((id) => nameById.has(id))
  const assigneeNames = orderedAssigneeIds.map((id) => nameById.get(id) ?? "")
  const assigneeTeamIds = Array.from(new Set(
    orderedAssigneeIds
      .map((id) => memberById.get(id)?.teamId)
      .filter((id): id is string => !!id),
  ))
  const subteamNameById = new Map(subteams.map((st) => [st.id, st.name]))
  const orderedSubteamIds = assignedSubteamIds.filter((id) => subteamNameById.has(id))
  const assignedSubteamNames = orderedSubteamIds.map((id) => subteamNameById.get(id) ?? "")

  const assigneeLabel = assigneeNames.length > 0
    ? assigneeNames.join(", ")
    : assignedSubteamNames.length === 1
      ? `${assignedSubteamNames[0]} team`
      : assignedSubteamNames.length > 1
        ? `${assignedSubteamNames.join(", ")} teams`
        : "Unassigned"

  return {
    assigneeIds: orderedAssigneeIds,
    assigneeNames,
    assigneeTeamIds,
    assignedSubteamIds: orderedSubteamIds,
    assignedSubteamNames,
    assigneeId: orderedAssigneeIds[0] ?? null,
    assigneeLabel,
    assignedSubteamId: orderedSubteamIds[0] ?? null,
  }
}

// ─── Task CRUD ────────────────────────────────────────────────────────────────

export async function getAllTasks(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    await ensureDefaultProjectsAndTasks(user)
    const [tasks, names] = await Promise.all([
      prisma.task.findMany({
        where: { project: { organizationId: user.organizationId } },
        include: TASK_INCLUDE,
        orderBy: { createdAt: "asc" },
      }),
      loadNames(user.organizationId),
    ])
    res.json(tasks.filter((t) => canSeeTask(user, t, names)).map((t) => serializeTask(t, user, names)))
  } catch (err) { next(err) }
}

export async function getTasksForProject(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const projectId = String(req.params.id)

    const [tasks, names] = await Promise.all([
      prisma.task.findMany({
        where: { projectId, project: { organizationId: user.organizationId } },
        include: TASK_INCLUDE,
        orderBy: { createdAt: "asc" },
      }),
      loadNames(user.organizationId),
    ])
    res.json(tasks.filter((t) => canSeeTask(user, t, names)).map((t) => serializeTask(t, user, names)))
  } catch (err) { next(err) }
}

export async function createTask(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    if (user.role === Role.MEMBER) throw new ForbiddenError("Members cannot create tasks")

    let projectId = String(req.params.id)
    const { title, description, status, priority, due, tags, subteamId } = req.body

    if (!title || typeof title !== "string" || !title.trim()) {
      throw new ValidationError("Task title is required")
    }

    // If projectId is not found or empty, find or create the default project
    let project = await prisma.project.findFirst({
      where: {
        organizationId: user.organizationId,
        ...(projectId && projectId !== "undefined" && projectId !== "all" ? { id: projectId } : {}),
      },
    })

    if (!project) {
      project = await prisma.project.create({
        data: {
          organizationId: user.organizationId,
          teamId: user.teamId,
          name: "Rover Control System",
          color: "#6366f1",
          createdById: user.id,
        },
      })
    }

    // Subteam managers always create work inside their own subteam(s)
    const assignmentInput = readAssignmentInput(req.body)
    let requestedSubteamIds = assignmentInput.assignedSubteamIds ?? []
    if (user.role === Role.SUBTEAM_MANAGER) {
      if (user.subteamIds.length === 0) throw new ForbiddenError("You are not assigned to a subteam")
      if (requestedSubteamIds.length === 0) requestedSubteamIds = [user.subteamIds[0]]
    }

    const assignment = await resolveAssignments(user, {
      assigneeIds: assignmentInput.assigneeIds ?? [],
      assignedSubteamIds: requestedSubteamIds,
    })

    // Owning subteam/team: preferred explicit subteam, otherwise the first
    // subteam the task is assigned to.
    let owningSubteamId: string | null = null
    let owningTeamId: string | null = user.teamId
    const candidateSubteamId = subteamId ? String(subteamId) : assignment.assignedSubteamIds[0] ?? null
    if (candidateSubteamId) {
      const st = await prisma.subteam.findUnique({ where: { id: candidateSubteamId }, include: { team: true } })
      if (!st || st.team.organizationId !== user.organizationId) throw new ValidationError("Subteam not found")
      if (user.role === Role.TEAM_MANAGER && st.teamId !== user.teamId) throw new ForbiddenError("Subteam is not in your team")
      if (user.role === Role.SUBTEAM_MANAGER && !user.subteamIds.includes(st.id)) throw new ForbiddenError("You can only work inside your own subteam")
      owningSubteamId = st.id
      owningTeamId = st.teamId
    } else if (assignment.assigneeTeamIds.length > 0) {
      // No subteam chosen: the first assignee's team owns the task, so that
      // team's lead can see it on their board.
      owningTeamId = assignment.assigneeTeamIds[0]
    }

    const task = await prisma.task.create({
      data: {
        projectId: project.id,
        title: title.trim(),
        description: description?.trim() ?? null,
        status: status ?? "To Do",
        priority: priority ?? "Medium",
        assigneeId: assignment.assigneeId,
        assigneeIds: assignment.assigneeIds,
        assigneeLabel: assignment.assigneeLabel,
        assignedSubteamId: assignment.assignedSubteamId,
        assignedSubteamIds: assignment.assignedSubteamIds,
        teamId: owningTeamId,
        subteamId: owningSubteamId,
        due: due?.trim() ?? null,
        tags: Array.isArray(tags) ? tags : [],
        createdById: user.id,
      },
      include: TASK_INCLUDE,
    })
    const names = await loadNames(user.organizationId)
    const assignedNames = assignment.assigneeIds
      .map(id => names.members.get(id))
      .filter(Boolean)
      .join(", ")
    // Assignees get "assigned you"; their managers (and the team/subteam the
    // task was routed to) get an overview notification as well.
    await notifyTaskEvent({
      organizationId: user.organizationId,
      actorId: user.id,
      creatorId: user.id,
      assigneeIds: assignment.assigneeIds,
      teamIds: [owningTeamId, ...assignment.assigneeTeamIds].filter(Boolean) as string[],
      subteamIds: assignment.assignedSubteamIds,
      type: "task_assigned",
      title: "New task assigned",
      assigneeMessage: `${user.name} assigned you "${title.trim()}"`,
      managerMessage: `${user.name} created "${title.trim()}"${assignedNames ? ` and assigned it to ${assignedNames}` : " for the team"}.`,
    })
    res.status(201).json(serializeTask(task, user, names))
  } catch (err) { next(err) }
}

export async function updateTask(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const taskId = String(req.params.taskId)
    const body = req.body ?? {}

    const [existing, names] = await Promise.all([
      prisma.task.findUnique({ where: { id: taskId }, include: TASK_INCLUDE }),
      loadNames(user.organizationId),
    ])
    if (!existing) throw new NotFoundError("Task not found")
    if (existing.project.organizationId !== user.organizationId) throw new ForbiddenError("Access denied")
    if (!canSeeTask(user, existing, names)) throw new ForbiddenError("You cannot access this task")

    const canManage = canManageTask(user, existing, names)
    const isAssignee = assigneeIdsOf(existing).includes(user.id)

    const assignmentKeys = ["assigneeId", "assigneeIds", "assigneeLabel", "assignedSubteamId", "assignedSubteamIds"]
    const editKeys = ["title", "description", "priority", "due", "tags"]
    const touched = (keys: string[]) => keys.some((k) => body[k] !== undefined)
    const assignmentTouched = touched(assignmentKeys)

    let data: Record<string, any> = {}

    if (canManage) {
      // Full control. Subteam managers may add/remove people, but the subteams
      // the task is assigned to stay locked to the task's existing subteams.
      if (assignmentTouched) {
        const assignmentInput = readAssignmentInput(body)
        const assignment = await resolveAssignments(
          user,
          {
            assigneeIds: assignmentInput.assigneeIds ?? assigneeIdsOf(existing),
            assignedSubteamIds: user.role === Role.SUBTEAM_MANAGER
              ? taskSubteamScope(existing)
              : (assignmentInput.assignedSubteamIds ?? assignedSubteamIdsOf(existing)),
          },
          user.role === Role.SUBTEAM_MANAGER
            ? { allowedAssigneeIds: assigneeIdsOf(existing), lockedSubteamIds: taskSubteamScope(existing) }
            : undefined,
        )
        data.assigneeId = assignment.assigneeId
        data.assigneeIds = assignment.assigneeIds
        data.assigneeLabel = assignment.assigneeLabel
        data.assignedSubteamId = assignment.assignedSubteamId
        data.assignedSubteamIds = assignment.assignedSubteamIds
      }
    } else if (isAssignee) {
      // Regular assignee: may change status, description and tags only
      if (touched(["title", "priority", "due"])) {
        throw new ForbiddenError("Only a manager can change the title, priority or due date of this task")
      }
      // Any assignee cannot reassign the task
      if (assignmentTouched) {
        const assignmentInput = readAssignmentInput(body)
        const existingAssigneeIds = assigneeIdsOf(existing)
        const existingSubteamIds = assignedSubteamIdsOf(existing)
        const sameAssignees = assignmentInput.assigneeIds === undefined || (
          assignmentInput.assigneeIds.length === existingAssigneeIds.length &&
          assignmentInput.assigneeIds.every((id) => existingAssigneeIds.includes(id))
        )
        const sameSubteams = assignmentInput.assignedSubteamIds === undefined || (
          assignmentInput.assignedSubteamIds.length === existingSubteamIds.length &&
          assignmentInput.assignedSubteamIds.every((id) => existingSubteamIds.includes(id))
        )
        if (!sameAssignees || !sameSubteams) throw new ForbiddenError("You cannot reassign this task")
      }
    } else if (canChangeStatus(user, existing, names)) {
      // Receiving subteam manager: may only move the status
      if (touched(editKeys) || assignmentTouched) throw new ForbiddenError("You can only change the status of this task")
    } else {
      throw new ForbiddenError("You cannot edit this task")
    }

    if (canManage) {
      data = {
        ...data,
        ...(body.title?.trim()                     ? { title: body.title.trim() }                         : {}),
        ...(body.description !== undefined         ? { description: body.description?.trim() ?? null }   : {}),
        ...(body.priority                          ? { priority: body.priority }                          : {}),
        ...(body.due !== undefined                 ? { due: body.due?.trim() ?? null }                   : {}),
        ...(body.tags !== undefined                ? { tags: Array.isArray(body.tags) ? body.tags : [] }  : {}),
      }
    } else if (isAssignee) {
      data = {
        ...data,
        ...(body.description !== undefined         ? { description: body.description?.trim() ?? null }   : {}),
        ...(body.tags !== undefined                ? { tags: Array.isArray(body.tags) ? body.tags : [] }  : {}),
      }
    }
    if (body.status && canChangeStatus(user, existing, names)) data.status = body.status

    const updated = await prisma.task.update({ where: { id: taskId }, data, include: TASK_INCLUDE })
    const freshNames = await loadNames(user.organizationId)
    const oldAssigneeIds = assigneeIdsOf(existing)
    const newAssigneeIds = data.assigneeIds !== undefined
      ? uniqueStrings(data.assigneeIds)
      : oldAssigneeIds
    const addedAssigneeIds = newAssigneeIds.filter(id => !oldAssigneeIds.includes(id))
    const teamIds = [...taskTeamIds(updated, freshNames)]
    const subteamIds = [...assignedSubteamIdsOf(updated), ...(updated.subteamId ? [updated.subteamId] : [])]
    const creatorId = updated.createdById ?? null

    if (addedAssigneeIds.length > 0) {
      const assignedNames = addedAssigneeIds.map(id => freshNames.members.get(id)).filter(Boolean).join(", ")
      await notifyTaskEvent({
        organizationId: user.organizationId,
        actorId: user.id,
        creatorId,
        assigneeIds: addedAssigneeIds,
        teamIds,
        subteamIds,
        type: "task_assigned",
        title: "New task assigned",
        assigneeMessage: `${user.name} assigned you "${updated.title}"`,
        managerMessage: `${user.name} assigned "${updated.title}" to ${assignedNames || "the team"}.`,
      })
    }

    if (body.status && body.status !== existing.status) {
      await notifyTaskEvent({
        organizationId: user.organizationId,
        actorId: user.id,
        creatorId,
        assigneeIds: oldAssigneeIds,
        teamIds,
        subteamIds,
        type: "task_status",
        title: "Task status changed",
        assigneeMessage: `${user.name} moved "${updated.title}" to ${body.status}`,
        managerMessage: `${user.name} moved "${updated.title}" from ${existing.status} to ${body.status}.`,
      })
    }
    res.json(serializeTask(updated, user, freshNames))
  } catch (err) { next(err) }
}

export async function deleteTask(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const taskId = String(req.params.taskId)

    const [existing, names] = await Promise.all([
      prisma.task.findUnique({ where: { id: taskId }, include: TASK_INCLUDE }),
      loadNames(user.organizationId),
    ])
    if (!existing) throw new NotFoundError("Task not found")
    if (existing.project.organizationId !== user.organizationId) throw new ForbiddenError("Access denied")
    if (!canManageTask(user, existing, names)) throw new ForbiddenError("You cannot delete this task")

    await prisma.task.delete({ where: { id: taskId } })
    res.json({ message: "Task deleted" })
  } catch (err) { next(err) }
}
