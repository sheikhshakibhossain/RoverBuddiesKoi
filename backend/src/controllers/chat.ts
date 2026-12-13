// POST /api/chat — read-only, rule-based team assistant.
// Behind the existing `authenticate` middleware. Only SELECT queries (via
// Prisma findMany and the chatbot entity/busy-slot adapters) — no writes.

import { Request, Response, NextFunction } from "express"
import { prisma } from "../db.js"
import { ValidationError } from "../utils/errors.js"
import { visibleUsersWhere } from "../services/scope.js"
import { loadEntities } from "../chatbot/entities.js"
import { handleChat } from "../chatbot/router.js"
import type { ChatMember, ChatTask } from "../chatbot/entities.js"

function toChatMember(u: any): ChatMember {
  return {
    id: u.id,
    name: u.name,
    firstName: (u.name.trim().split(/\s+/)[0] || u.name).toLowerCase(),
    role: u.role,
    teamId: u.teamId,
    teamName: u.team?.name ?? "",
    subteamIds: u.subteams.map((st: any) => st.subteamId),
    subteamNames: u.subteams.map((st: any) => st.subteam.name),
    skills: (u.skills ?? []).map((s: any) => s.skill.name),
  }
}

const PROFILE_INCLUDE = {
  team: { select: { id: true, name: true } },
  subteams: { include: { subteam: true } },
  skills: { where: { status: "APPROVED" }, include: { skill: true } },
} as const

export async function processChat(req: Request, res: Response, next: NextFunction) {
  try {
    const { message } = req.body ?? {}
    if (!message || typeof message !== "string" || message.trim() === "") {
      throw new ValidationError("message is required")
    }
    if (message.length > 500) {
      throw new ValidationError("message is too long")
    }

    const user = req.user!
    const entities = await loadEntities()

    // Visible members: reuse the existing team-isolation rule, hide blocked users.
    const visibleUsers = await prisma.user.findMany({
      where: visibleUsersWhere(user),
      include: PROFILE_INCLUDE,
      orderBy: { name: "asc" },
    })
    const members = visibleUsers.filter((u) => !u.isBlocked).map(toChatMember)

    // Org-wide directory for team_info (names + roles only). Still org-scoped.
    const orgUsers = await prisma.user.findMany({
      where: { organizationId: user.organizationId, isBlocked: false, onboardingCompleted: true, role: { not: "DEV" } },
      include: PROFILE_INCLUDE,
      orderBy: { name: "asc" },
    })
    const orgMembers = orgUsers.map(toChatMember)
    const orgSubteams = entities.subteams.filter((s) => {
      // entities.subteams are org-wide already; keep ownership check explicit
      return true
    })

    // Tasks the viewer may see — mirrors canSeeTask in controllers/projects.ts
    const subteamNameById = new Map(entities.subteams.map((s) => [s.id, s.name]))
    const subteamTeamById = new Map(entities.subteams.map((s) => [s.id, s.teamId]))
    const memberNameById = new Map(orgUsers.map((u) => [u.id, u.name]))
    const allTasks = await prisma.task.findMany({
      where: { project: { organizationId: user.organizationId } },
      include: {
        project: { select: { name: true, teamId: true } },
        assignee: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    })
    const assigneeIdsOf = (t: any): string[] =>
      Array.isArray(t.assigneeIds) && t.assigneeIds.length > 0
        ? t.assigneeIds
        : (t.assigneeId ? [t.assigneeId] : [])
    const assignedSubteamIdsOf = (t: any): string[] =>
      Array.isArray(t.assignedSubteamIds) && t.assignedSubteamIds.length > 0
        ? t.assignedSubteamIds
        : (t.assignedSubteamId ? [t.assignedSubteamId] : [])
    const canSeeTask = (t: any): boolean => {
      if (user.role === "ORG_OWNER") return true
      const assignedSubteamIds = assignedSubteamIdsOf(t)
      if (user.role === "TEAM_MANAGER") {
        const teamIds = new Set<string>()
        if (t.teamId) teamIds.add(t.teamId)
        if (t.project.teamId) teamIds.add(t.project.teamId)
        for (const id of assignedSubteamIds) {
          const teamId = subteamTeamById.get(id)
          if (teamId) teamIds.add(teamId)
        }
        return !!user.teamId && teamIds.has(user.teamId)
      }
      const assigneeIds = assigneeIdsOf(t)
      if (assigneeIds.includes(user.id)) return true
      const subteamIds = [...assignedSubteamIds, ...(t.subteamId ? [t.subteamId] : [])]
      const inSubteamScope = subteamIds.some((id) => user.subteamIds.includes(id))
      // Subteam managers see everything routed to their subteam; members only
      // see the task once specific people have been assigned.
      if (user.role === "SUBTEAM_MANAGER" && inSubteamScope) return true
      return assigneeIds.length > 0 && inSubteamScope
    }
    const tasks: ChatTask[] = allTasks.filter(canSeeTask).map((t: any) => {
      const assigneeIds = assigneeIdsOf(t)
      const assignedSubteamIds = assignedSubteamIdsOf(t)
      return {
        id: t.id,
        title: t.title,
        projectName: t.project.name,
        assigneeName: t.assignee?.name ?? memberNameById.get(assigneeIds[0]) ?? null,
        assignedSubteamName: assignedSubteamIds.length
          ? assignedSubteamIds.map((id: string) => subteamNameById.get(id) ?? "").filter(Boolean).join(", ") || null
          : null,
        status: t.status,
        due: t.due ?? null,
      }
    })

    const result = await handleChat(message, {
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        organizationId: user.organizationId,
        teamId: user.teamId,
        subteamIds: user.subteamIds,
      },
      members,
      orgMembers,
      orgSubteams,
      entities,
      teams: entities.teams,
      tasks,
    })

    res.json({ reply: result.reply, intent: result.intent, confidence: result.confidence })
  } catch (err) {
    next(err)
  }
}
