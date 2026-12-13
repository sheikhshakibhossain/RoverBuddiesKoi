import { Role } from "@prisma/client"
import type { AuthenticatedUser } from "../middlewares/auth.js"

// Team isolation rules shared by every endpoint.
// Organization owners (and hidden DEV profiles) see the whole organization. Everyone else sees only their own team.
// DEV profiles are completely hidden from all member lists, searches, and public surfaces.

export interface ScopedTarget {
  id: string
  role: Role
  teamId: string | null
  subteamIds: string[]
}

export function isOwnerLike(role: Role | string): boolean {
  return role === Role.ORG_OWNER || role === Role.DEV || role === "ORG_OWNER" || role === "DEV"
}

// Prisma `where` for users the viewer is allowed to see.
// Managers also see accounts with no team yet (profile setup incomplete),
// so they can assign a team/subteam to them.
// Accounts whose profile form was not finished (onboardingCompleted=false)
// are hidden from every member list until they complete it.
// DEV role accounts are ALWAYS hidden from all member lists and surfaces.
export function visibleUsersWhere(viewer: AuthenticatedUser) {
  const complete = { onboardingCompleted: true, approvalStatus: "APPROVED", role: { not: Role.DEV } }
  if (isOwnerLike(viewer.role)) return { organizationId: viewer.organizationId, ...complete }
  if (viewer.role === Role.TEAM_MANAGER || viewer.role === Role.SUBTEAM_MANAGER) {
    return {
      organizationId: viewer.organizationId,
      ...complete,
      OR: [{ teamId: viewer.teamId ?? "__none__" }, { teamId: null }],
    }
  }
  return { organizationId: viewer.organizationId, teamId: viewer.teamId ?? "__none__", ...complete }
}

export function canViewUser(viewer: AuthenticatedUser, target: ScopedTarget): boolean {
  // Nobody can view a DEV profile on public/member surfaces
  if (target.role === Role.DEV) return false
  if (isOwnerLike(viewer.role)) return true
  if (!!viewer.teamId && target.teamId === viewer.teamId) return true
  // Managers can see (and assign) accounts that have no team yet
  if ((viewer.role === Role.TEAM_MANAGER || viewer.role === Role.SUBTEAM_MANAGER) && target.teamId === null) {
    return true
  }
  return false
}

// Who may view a member's full weekly routine on their profile.
// Org owners and DEV see the whole organization; a team manager (team lead) sees their
// own team; a subteam manager sees only members who share one of their subteams.
// Regular members never see another member's detailed routine.
export function canViewRoutine(viewer: AuthenticatedUser, target: ScopedTarget): boolean {
  if (target.role === Role.DEV) return false
  if (isOwnerLike(viewer.role)) return true
  if (!viewer.teamId || target.teamId !== viewer.teamId) return false
  if (viewer.role === Role.TEAM_MANAGER) return true
  if (viewer.role === Role.SUBTEAM_MANAGER) {
    return target.subteamIds.some((id) => viewer.subteamIds.includes(id))
  }
  return false
}

// Who may block, approve skills for, or otherwise manage a member
export function canManageUser(viewer: AuthenticatedUser, target: ScopedTarget): boolean {
  if (viewer.id === target.id) return false
  if (target.role === Role.DEV) return false
  if (viewer.role === Role.DEV) return true
  if (target.role === Role.ORG_OWNER) return false
  if (viewer.role === Role.ORG_OWNER) return true
  if (viewer.role === Role.TEAM_MANAGER) {
    // A team manager can also manage accounts that have no team yet
    return target.role !== Role.TEAM_MANAGER && (!!viewer.teamId && (target.teamId === viewer.teamId || target.teamId === null))
  }
  if (viewer.role === Role.SUBTEAM_MANAGER) {
    return (
      target.role === Role.MEMBER &&
      !!viewer.teamId && target.teamId === viewer.teamId &&
      target.subteamIds.some((id) => viewer.subteamIds.includes(id))
    )
  }
  return false
}
