import { BarChart3, Bug, Calendar, Code2, Layers, LayoutDashboard, ListTodo, Settings, Shield, Users } from "lucide-react"

export type NavPage = "dashboard" | "my-tasks" | "members" | "heatmap" | "projects" | "meeting-planner" | "manage-members" | "member-profile" | "report-issue" | "settings" | "developer"

const ALL_PAGES = ["dashboard", "my-tasks", "members", "heatmap", "projects", "meeting-planner", "manage-members", "report-issue", "settings"]

export const DEFAULT_PAGE_PERMS: Record<string, string[]> = {
  // Hidden developer profile: every page plus the developer console.
  "dev": [...ALL_PAGES, "developer"],
  "org-owner": [...ALL_PAGES],
  "team-manager": [...ALL_PAGES],
  "subteam-manager": [...ALL_PAGES],
  "member": ["dashboard", "my-tasks", "members", "heatmap", "projects", "report-issue", "settings"],
}

export const DEFAULT_FEATURE_PERMS: Record<string, string[]> = {
  "dev": ["Full system access", "CRM support tools", "Academic calendar", "Exam routine upload"],
  "org-owner": ["Manage all teams", "Configure semesters", "View org analytics", "Assign/revoke roles", "Approve skills globally"],
  "team-manager": ["Manage team", "Create & manage subteams", "Assign Subteam Managers", "Approve member skills", "View team analytics"],
  "subteam-manager": ["Manage subteam", "Add/remove members", "Approve member skills", "View subteam schedules", "View subteam analytics"],
  "member": ["Upload class routine", "Update profile", "Request new skills", "View availability", "Search subteam members", "Contact teammates"],
}

export const ALL_PAGE_OPTIONS: { id: string; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "my-tasks", label: "My Space" },
  { id: "members", label: "Members" },
  { id: "manage-members", label: "Manage Members" },
  { id: "heatmap", label: "Heatmap" },
  { id: "projects", label: "Projects & Kanban" },
  { id: "meeting-planner", label: "Scheduler" },
  { id: "report-issue", label: "Report Issue" },
  { id: "settings", label: "Settings" },
  { id: "developer", label: "Developer Console" },
]

export const ALL_FEATURE_OPTIONS: Record<string, string[]> = {
  "team-manager": ["Manage team", "Create & manage subteams", "Assign Subteam Managers", "Approve member skills", "View team analytics"],
  "subteam-manager": ["Manage subteam", "Add/remove members", "Approve member skills", "View subteam schedules", "View subteam analytics"],
  "member": ["Upload class routine", "Update profile", "Request new skills", "View availability", "Search subteam members", "Contact teammates"],
}

export const ALL_NAV: { id: NavPage; label: string; icon: React.ReactNode }[] = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={15} /> },
  { id: "my-tasks", label: "My Space", icon: <ListTodo size={15} /> },
  { id: "members", label: "Members", icon: <Users size={15} /> },
  { id: "manage-members", label: "Manage Members", icon: <Shield size={15} /> },
  { id: "heatmap", label: "Heatmap", icon: <BarChart3 size={15} /> },
  { id: "projects", label: "Projects & Kanban", icon: <Layers size={15} /> },
  { id: "meeting-planner", label: "Scheduler", icon: <Calendar size={15} /> },
  { id: "report-issue", label: "Report Issue", icon: <Bug size={15} /> },
  { id: "settings", label: "Settings", icon: <Settings size={15} /> },
  { id: "developer", label: "Developer", icon: <Code2 size={15} /> },
]
