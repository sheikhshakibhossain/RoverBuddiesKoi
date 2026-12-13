import { fetchProjectsAndTasks } from "@/lib/projects"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { useCachedQuery } from "@/lib/query-cache"
import { formatDateDisplay } from "@/lib/date"
import { useUser } from "@/lib/user-context"

export function WorkContributions() {
  const user = useUser()
  const projectsQuery = useCachedQuery("projects", fetchProjectsAndTasks)
  const projects: any[] = projectsQuery.data?.p || []
  const tasks: any[] = projectsQuery.data?.t || []
  const loading = projectsQuery.loading
  const mine = tasks.filter(t =>
    (Array.isArray(t.assigneeIds) && t.assigneeIds.includes(user.id)) || t.assigneeId === user.id
  )

  if (loading) {
    return <div className="p-4 rounded-xl bg-muted text-xs text-muted-foreground animate-pulse text-center">Loading your contributions...</div>
  }
  if (mine.length === 0) {
    return (
      <div className="p-6 rounded-xl bg-muted/60 text-center space-y-1.5">
        <p className="text-sm font-medium text-foreground">No Tasks Assigned Yet</p>
        <p className="text-xs text-muted-foreground">Work items assigned to you from the Projects & Kanban Board will show here.</p>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {mine.map((t, idx) => {
        const proj = projects.find(p => p.id === t.projectId)
        const isDone = t.status === "Completed"
        const isInProgress = t.status === "In Progress"
        return (
          <div key={t.id || idx} className="p-3.5 rounded-xl bg-muted border border-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: proj?.color || "#6366f1" }} />
                <p className="text-sm font-semibold text-foreground truncate">{t.title}</p>
              </div>
              <Badge variant={isDone ? "success" : isInProgress ? "warning" : "secondary"} className="text-[10px] shrink-0">
                {t.status}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {proj?.name || "Rover Control System"} · Priority: <span className="font-medium text-foreground">{t.priority}</span> · Due: <span className="font-medium text-foreground">{formatDateDisplay(t.due) || "—"}</span>
            </p>
            {t.description && <p className="text-xs text-muted-foreground/90 line-clamp-2">{t.description}</p>}
            {t.tags && t.tags.length > 0 && (
              <div className="flex gap-1.5 flex-wrap pt-1">
                {t.tags.map((tag: string) => <Badge key={tag} variant="secondary" className="text-[10px]">{tag}</Badge>)}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
