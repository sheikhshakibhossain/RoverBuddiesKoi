import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PRIORITY_STYLES } from "@/lib/kanban"
import { formatDateDisplay } from "@/lib/date"
import { PRIORITY_ORDER, useMyTasks } from "@/lib/my-tasks"
import { cn } from "@/lib/utils"
import { ArrowRight, ListTodo } from "lucide-react"

// Dashboard section: the current user's pending tasks (not completed)
export function MyTasksCard({ onViewAll }: { onViewAll: () => void }) {
  const { projects, pending, counts, loading } = useMyTasks()
  const shown = [...pending]
    .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) || String(a.due).localeCompare(String(b.due)))
    .slice(0, 5)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <ListTodo size={15} className="text-primary" /> My Pending Tasks
              <Badge variant="secondary" className="text-[11px] font-mono px-2">{pending.length}</Badge>
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">Tasks assigned to you that are not completed yet</CardDescription>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs" onClick={onViewAll}>
            View all <ArrowRight size={12} />
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          <Badge variant="secondary" className="text-[10px]">Pending {counts.pending}</Badge>
          <Badge variant="warning" className="text-[10px]">In Progress {counts.inProgress}</Badge>
          <Badge variant="success" className="text-[10px]">Completed {counts.completed}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <div className="p-4 rounded-xl bg-muted text-xs text-muted-foreground animate-pulse text-center">Loading your tasks...</div>
        ) : shown.length === 0 ? (
          <div className="p-5 rounded-xl bg-muted/60 text-center">
            <p className="text-sm font-medium text-foreground">No pending tasks</p>
            <p className="text-xs text-muted-foreground mt-1">Tasks assigned to you will appear here.</p>
          </div>
        ) : shown.map(t => {
          const proj = projects.find(p => p.id === t.projectId)
          const prio = PRIORITY_STYLES[t.priority as keyof typeof PRIORITY_STYLES]
          return (
            <div key={t.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: proj?.color || "#6366f1" }} />
                  <p className="text-sm font-semibold text-foreground truncate">{t.title}</p>
                </div>
                <p className="text-[11px] text-muted-foreground truncate">
                  {proj?.name || "Project"}{t.due ? ` · Due ${formatDateDisplay(t.due)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {prio && <span className={cn("text-[10px] font-semibold", prio.text)}>{prio.label}</span>}
                <Badge variant={t.status === "In Progress" ? "warning" : "secondary"} className="text-[10px]">{t.status}</Badge>
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
