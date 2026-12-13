import { AssignPayload, Member } from "@/types/app"
import { AppUser } from "@/lib/user-context"

export function roleLabelFromValue(value: AssignPayload["role"]): string {
  if (value === "TEAM_MANAGER") return "Team Manager"
  if (value === "SUBTEAM_MANAGER") return "Subteam Manager"
  return "Member"
}

export function roleValueFromLabel(label: string): AssignPayload["role"] {
  if (label === "Team Manager") return "TEAM_MANAGER"
  if (label === "Subteam Manager") return "SUBTEAM_MANAGER"
  return "MEMBER"
}

// Mirrors the backend rules: owners manage anyone; team managers manage non-leader members of their own team.

export function canAssignMemberTo(editor: AppUser, member: Member): boolean {
  if (editor.role === "org-owner" || editor.role === "dev") return member.role !== "Organization Owner" && member.role !== "Developer"
  if (editor.role === "team-manager") {
    if (member.id === editor.id) return false
    if (member.role === "Team Manager" || member.role === "Organization Owner") return false
    return !member.team || member.team === editor.team
  }
  return false
}
