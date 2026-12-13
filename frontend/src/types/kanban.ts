import { Progress } from "@/components/ui/progress"

export type KanbanStatus = "Backlog" | "To Do" | "In Progress" | "Review" | "Testing" | "Completed"

export type KanbanPriority = "Low" | "Medium" | "High" | "Critical"

export interface KanbanProject {
  id: string
  name: string
  color: string
  description: string
  createdAt: string
}

export interface KanbanTask {
  id: string
  projectId: string
  title: string
  description: string
  status: KanbanStatus
  priority: KanbanPriority
  assignee: string
  createdByName?: string
  due: string
  tags: string[]
  createdAt: string
  assigneeId?: string | null
  assigneeIds?: string[]
  assigneeNames?: string[]
  assignedSubteamId?: string | null
  assignedSubteamIds?: string[]
  assignedSubteamNames?: string[]
  subteamId?: string | null
  subteamName?: string
  teamName?: string
  canManage?: boolean
  canChangeStatus?: boolean
}

export type AssignOptions = {
  members: { id: string; name: string; teamId?: string | null; subteamIds: string[] }[]
  subteams: { id: string; name: string; teamId: string; teamName: string }[]
  lockedSubteamIds?: string[]
}
