import { Request, Response, NextFunction } from "express"
import { Role } from "@prisma/client"
import { prisma } from "../db.js"
import type { AuthenticatedUser } from "../middlewares/auth.js"
import { canManageUser } from "../services/scope.js"

export { createNotification } from "../services/notifications.js"

const DAY_MS = 24 * 60 * 60 * 1000

// A compact live overview for managers: the counts behind the bell, computed
// from current data rather than only from stored notification rows.
async function managerSummary(user: AuthenticatedUser) {
  const managerRoles: Role[] = [Role.DEV, Role.ORG_OWNER, Role.TEAM_MANAGER, Role.SUBTEAM_MANAGER]
  if (!managerRoles.includes(user.role)) return null

  const since = new Date(Date.now() - DAY_MS)
  const memberWhere: any = { organizationId: user.organizationId, approvalStatus: "PENDING" }
  if (user.role === Role.SUBTEAM_MANAGER) {
    memberWhere.role = Role.MEMBER
    memberWhere.subteams = { some: { subteamId: { in: user.subteamIds } } }
  } else if (user.role === Role.TEAM_MANAGER) {
    memberWhere.teamId = user.teamId
    memberWhere.role = { in: [Role.MEMBER, Role.SUBTEAM_MANAGER] }
  }

  const [statusChanges, assignments, pendingMembers, pendingSkillRows] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, type: "task_status", createdAt: { gte: since } } }),
    prisma.notification.count({ where: { userId: user.id, type: "task_assigned", createdAt: { gte: since } } }),
    prisma.user.count({ where: memberWhere }),
    prisma.userSkill.findMany({
      where: { status: "PENDING", user: { organizationId: user.organizationId } },
      include: { user: { include: { team: true, subteams: true } } },
    }),
  ])

  const pendingSkills = pendingSkillRows.filter(row => canManageUser(user, {
    id: row.user.id,
    role: row.user.role,
    teamId: row.user.teamId,
    subteamIds: row.user.subteams.map(st => st.subteamId),
  })).length

  return {
    taskStatusChanges24h: statusChanges,
    newTaskAssignments24h: assignments,
    pendingMemberRequests: pendingMembers,
    pendingSkillRequests: pendingSkills,
  }
}

export async function listNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!
    const [items, unread, summary] = await Promise.all([
      prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
      prisma.notification.count({ where: { userId: user.id, read: false } }),
      managerSummary(user),
    ])
    res.json({ items, unread, summary })
  } catch (e) { next(e) }
}

export async function markRead(req: Request, res: Response, next: NextFunction) {
  try {
    await prisma.notification.updateMany({
      where: { id: String(req.params.id), userId: req.user!.id },
      data: { read: true },
    })
    res.json({ ok: true })
  } catch (e) { next(e) }
}

export async function markAllRead(req: Request, res: Response, next: NextFunction) {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id },
      data: { read: true },
    })
    res.json({ ok: true })
  } catch (e) { next(e) }
}
