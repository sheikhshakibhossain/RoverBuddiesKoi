import { createContext, useContext } from "react"

export type UserRole = "dev" | "org-owner" | "team-manager" | "subteam-manager" | "member"

export interface AppUser {
  id: string
  name: string
  initials: string
  email: string
  role: UserRole
  team: string        // primary team assignment
  subteam: string     // primary subteam assignment
  batch: string
  whatsapp: string
  universityEmail?: string
  universityId?: string
  dateOfBirth?: string
  emailVerified?: boolean
  onboardingCompleted?: boolean
  approvalStatus?: string
}

export interface UserCtx {
  user: AppUser
  setUser: (u: AppUser) => void
  updateUser: (u: Partial<AppUser>) => void
  pagePerms: Record<string, string[]>
  setPagePerms: (p: Record<string, string[]>) => void
  featurePerms: Record<string, string[]>
  setFeaturePerms: (p: Record<string, string[]>) => void
}

export const UserContext = createContext<UserCtx | null>(null)

export function useUserCtx(): UserCtx {
  const ctx = useContext(UserContext)
  if (!ctx) throw new Error("useUserCtx must be inside UserContext.Provider")
  return ctx
}

export function useUser(): AppUser {
  return useUserCtx().user
}

// ─── Role helpers ─────────────────────────────────────────────────────────────

export function normalizeRole(roleStr: string): UserRole {
  if (!roleStr) return "member"
  const lower = roleStr.toLowerCase().replace(/_/g, "-")
  // Hidden developer profile: full access, never listed anywhere.
  if (lower === "dev" || lower.includes("developer")) return "dev"
  if (lower.includes("owner")) return "org-owner"
  // Check subteam first: "subteam-manager" also contains "team-manager"
  if (lower.includes("subteam-manager")) return "subteam-manager"
  if (lower.includes("team-manager")) return "team-manager"
  if (lower.includes("team") && !lower.includes("subteam")) return "team-manager"
  return "member"
}

export function roleLabel(role: UserRole): string {
  const map: Record<UserRole, string> = {
    "dev":             "Developer",
    "org-owner":       "Organization Owner",
    "team-manager":    "Team Manager",
    "subteam-manager": "Subteam Manager",
    "member":          "Member",
  }
  return map[role] || "Member"
}

// The developer profile is an invisible super-admin: it is never shown in a
// member list, search or public surface, but has every page available.
export const isDev = (role: UserRole) => normalizeRole(role) === "dev"
export const isOwnerLike = (role: UserRole) => {
  const norm = normalizeRole(role)
  return norm === "dev" || norm === "org-owner"
}

const ALL_ROLES: UserRole[] = ["dev", "org-owner", "team-manager", "subteam-manager", "member"]

export function canAccessPage(role: UserRole, page: string): boolean {
  const norm = normalizeRole(role)
  if (norm === "dev") return true
  const matrix: Record<string, UserRole[]> = {
    dashboard:         ["org-owner", "team-manager", "subteam-manager", "member"],
    "my-tasks":        ["org-owner", "team-manager", "subteam-manager", "member"],
    members:           ["org-owner", "team-manager", "subteam-manager", "member"],
    heatmap:           ["org-owner", "team-manager", "subteam-manager", "member"],
    projects:          ["org-owner", "team-manager", "subteam-manager", "member"],
    "meeting-planner": ["org-owner", "team-manager", "subteam-manager"],
    "manage-members":  ["org-owner", "team-manager", "subteam-manager"],
    "member-profile":  ["org-owner", "team-manager", "subteam-manager", "member"],
    "report-issue":    ["org-owner", "team-manager", "subteam-manager", "member"],
    settings:          ["org-owner", "team-manager", "subteam-manager", "member"],
    developer:         ["dev"],
  }
  return (matrix[page] ?? []).includes(norm)
}

// Members never see the Scheduler; every manager (and the hidden dev) does.
export function canViewScheduler(role: UserRole): boolean {
  const norm = normalizeRole(role)
  return norm !== "member"
}

// Managers can create meetings. Members cannot.
export function canScheduleMeetings(role: UserRole): boolean {
  const norm = normalizeRole(role)
  return norm === "dev" || norm === "org-owner" || norm === "team-manager" || norm === "subteam-manager"
}

// Who manages announcements / events / the scheduler panels.
export function canManageScheduler(role: UserRole): boolean {
  return canScheduleMeetings(role)
}

// Scope helpers used by pages to filter data
export function teamScope(user: AppUser): string | null {
  const norm = normalizeRole(user.role)
  if (norm === "dev" || norm === "org-owner") return null   // no restriction
  return user.team                                          // everyone else scoped to own team
}

export function subteamScope(user: AppUser): string | null {
  const norm = normalizeRole(user.role)
  if (norm === "dev" || norm === "org-owner" || norm === "team-manager") return null
  return user.subteam                                        // subteam-manager and member
}

export { ALL_ROLES }
