import { Role } from "@prisma/client"
import { prisma } from "../db.js"
import type { AuthenticatedUser } from "../middlewares/auth.js"
import { canManageUser, type ScopedTarget } from "./scope.js"

// All notification writes go through here so the event types stay consistent.
export async function createNotification(userId: string, type: string, title: string, message: string) {
  try {
    await prisma.notification.create({ data: { userId, type, title, message } })
  } catch (e) {
    console.error("notif create failed", e)
  }
}

type ScopeUser = {
  id: string
  email: string
  name: string
  role: Role
  organizationId: string
  teamId: string | null
  approvalStatus: string
  subteams?: { subteamId: string }[]
}

function asViewer(user: ScopeUser): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
    teamId: user.teamId,
    subteamIds: (user.subteams || []).map(st => st.subteamId),
    approvalStatus: user.approvalStatus || "APPROVED",
  }
}

function asTarget(user: ScopeUser): ScopedTarget {
  return {
    id: user.id,
    role: user.role,
    teamId: user.teamId ?? null,
    subteamIds: (user.subteams || []).map(st => st.subteamId),
  }
}

async function managersInOrganization(organizationId: string): Promise<ScopeUser[]> {
  return prisma.user.findMany({
    where: {
      organizationId,
      role: { in: [Role.ORG_OWNER, Role.TEAM_MANAGER, Role.SUBTEAM_MANAGER] },
      onboardingCompleted: true,
      approvalStatus: "APPROVED",
      isBlocked: false,
    },
    include: { subteams: true },
  })
}

// Notify every manager allowed to manage this member. Used for new member
// requests and newly submitted skill requests so the right people see the queue.
export async function notifyManagersAboutUser(
  target: ScopeUser,
  event: { type: string; title: string; message: string },
  excludeIds: string[] = [],
) {
  const managers = await managersInOrganization(target.organizationId)
  const scoped = asTarget(target)
  for (const manager of managers) {
    if (manager.id === target.id || excludeIds.includes(manager.id)) continue
    if (!canManageUser(asViewer(manager), scoped)) continue
    await createNotification(manager.id, event.type, event.title, event.message)
  }
}

// Task events reach the assignees (member notifications) and the managers who
// are allowed to manage those assignees or created the task (manager overview).
export async function notifyTaskEvent(input: {
  organizationId: string
  actorId: string
  creatorId?: string | null
  assigneeIds: string[]
  teamIds?: string[]
  subteamIds?: string[]
  type: "task_assigned" | "task_status"
  title: string
  assigneeMessage: string
  managerMessage?: string
}) {
  const { organizationId, actorId, assigneeIds, type, title, assigneeMessage } = input
  const recipients = Array.from(new Set(assigneeIds)).filter(id => id !== actorId)
  if (recipients.length === 0 && !input.creatorId) return

  const [people, managers] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: recipients }, organizationId },
      include: { subteams: true },
    }),
    managersInOrganization(organizationId),
  ])

  for (const person of people) {
    await createNotification(person.id, type, title, assigneeMessage)
  }

  const managerMessage = input.managerMessage || assigneeMessage
  const notified = new Set<string>([actorId, ...recipients])
  for (const manager of managers) {
    if (notified.has(manager.id)) continue

    // Tasks can be routed to a team or subteam instead of a named person.
    const ownsTeam = manager.role === Role.TEAM_MANAGER && !!manager.teamId && (input.teamIds || []).includes(manager.teamId)
    const ownsSubteam = (input.subteamIds || []).some(id => (manager.subteams || []).some(st => st.subteamId === id))
    const managesAssignee = people.some(person => canManageUser(asViewer(manager), asTarget(person)))
    if (manager.role !== Role.ORG_OWNER && !ownsTeam && !ownsSubteam && !managesAssignee) continue

    notified.add(manager.id)
    await createNotification(manager.id, type, title, managerMessage)
  }

  // The task creator still needs the update even if they are outside the
  // assignees' management chain (e.g. a manager from another team).
  if (input.creatorId && !notified.has(input.creatorId)) {
    await createNotification(input.creatorId, type, title, managerMessage)
  }
}
