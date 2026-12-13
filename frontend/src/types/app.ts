export type AvailStatus = "free" | "in-class" | "soon" | "missing"

export type DayOfWeek = "Sat" | "Sun" | "Mon" | "Tue" | "Wed" | "Thu" | "Fri"

export interface ClassSlot {
  day: DayOfWeek
  startTime: string
  endTime: string
  course: string
  room?: string
}

export interface Member {
  id: string; name: string; email?: string; initials: string; org: string; team: string; subteams: string[]
  status: AvailStatus; nextChange: string; currentClass?: string; remainingMin?: number
  skills: string[]; batch: string; whatsapp: string; role: string
  schedule: ClassSlot[]
  isBlocked?: boolean; canManage?: boolean; teamId?: string; subteamIds?: string[]
  // Manager-only detailed routine (full weekly class schedule) on a member profile
  canViewRoutine?: boolean
  routine?: ClassSlot[]
}

export type BadgeVariant = "success" | "destructive" | "warning" | "muted"

export type AssignPayload = {
  teamId: string
  teamName: string
  subteamId: string | null
  subteamName: string | null
  role: "MEMBER" | "SUBTEAM_MANAGER" | "TEAM_MANAGER"
}
