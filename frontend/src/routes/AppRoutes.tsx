import { useUserCtx, canViewScheduler } from "@/lib/user-context"
import type { NavPage } from "@/routes/navigation"
import { AccessDenied } from "@/components/common/AccessDenied"
import { DashboardPage } from "@/pages/dashboard/DashboardPage"
import { MyTasksPage } from "@/pages/my-tasks/MyTasksPage"
import { MembersPage } from "@/pages/members/MembersPage"
import { MemberProfilePage } from "@/pages/members/MemberProfilePage"
import { ManageMembersPage } from "@/pages/members/ManageMembersPage"
import { HeatmapPage } from "@/pages/heatmap/HeatmapPage"
import { ProjectsPage } from "@/pages/kanban/ProjectsPage"
import { MeetingPlannerPage } from "@/pages/meeting-planner/MeetingPlannerPage"
import { SettingsPage } from "@/pages/settings/SettingsPage"
import { ReportIssuePage } from "@/pages/issues/ReportIssuePage"
import { DeveloperPage } from "@/pages/developer/DeveloperPage"

// Maps each page id to its screen. Access rules come from the role's page permissions.
export function AppRoutes({ page, onNavigate, onUploadRoutine, settingsTab, onSettingsTabChange, profileMemberId }: {
  page: NavPage
  onNavigate: (page: NavPage) => void
  onUploadRoutine: () => void
  settingsTab: string
  onSettingsTabChange: (tab: string) => void
  profileMemberId: string | null
}) {
  const { user, pagePerms } = useUserCtx()

  if (page !== "member-profile" && !(pagePerms[user.role] ?? []).includes(page)) {
    return <AccessDenied requiredRole="Team Manager" />
  }
  if (page === "meeting-planner" && !canViewScheduler(user.role)) {
    return <AccessDenied requiredRole="Team Manager" />
  }

  switch (page) {
    case "dashboard": return <DashboardPage onUploadRoutine={onUploadRoutine} onNavigate={onNavigate} />
    case "my-tasks": return <MyTasksPage />
    case "members": return <MembersPage />
    case "member-profile": return <MemberProfilePage memberId={profileMemberId ?? ""} onBack={() => onNavigate("members")} />
    case "manage-members": return <ManageMembersPage />
    case "heatmap": return <HeatmapPage />
    case "projects": return <ProjectsPage />
    case "meeting-planner": return <MeetingPlannerPage />
    case "report-issue": return <ReportIssuePage />
    case "settings": return <SettingsPage onUploadRoutine={onUploadRoutine} tab={settingsTab} onTabChange={onSettingsTabChange} />
    case "developer": return <DeveloperPage />
  }
  // Unknown/stale page id (e.g. from a saved session): fall back to the dashboard
  return <DashboardPage onUploadRoutine={onUploadRoutine} onNavigate={onNavigate} />
}
