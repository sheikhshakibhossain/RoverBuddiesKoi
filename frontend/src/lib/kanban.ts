import { KanbanPriority, KanbanStatus } from "@/types/kanban"
import { Progress } from "@/components/ui/progress"
import { formatDateDisplay } from "@/lib/date"

export const KANBAN_COLUMNS: { id: KanbanStatus; label: string; color: string; bg: string; border: string }[] = [
  { id: "Backlog", label: "Backlog", color: "text-slate-400", bg: "bg-slate-500/10", border: "border-slate-500/20" },
  { id: "To Do", label: "To Do", color: "text-blue-400", bg: "bg-blue-500/10", border: "border-blue-500/20" },
  { id: "In Progress", label: "In Progress", color: "text-amber-400", bg: "bg-amber-500/10", border: "border-amber-500/20" },
  { id: "Review", label: "Review", color: "text-violet-400", bg: "bg-violet-500/10", border: "border-violet-500/20" },
  { id: "Testing", label: "Testing", color: "text-orange-400", bg: "bg-orange-500/10", border: "border-orange-500/20" },
  { id: "Completed", label: "Completed", color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
]

export const PRIORITY_STYLES: Record<KanbanPriority, { label: string; dot: string; text: string }> = {
  Low: { label: "Low", dot: "bg-slate-400", text: "text-slate-400" },
  Medium: { label: "Medium", dot: "bg-blue-400", text: "text-blue-400" },
  High: { label: "High", dot: "bg-amber-400", text: "text-amber-400" },
  Critical: { label: "Critical", dot: "bg-red-500", text: "text-red-400" },
}

export const PROJECT_PALETTE = ["#6366f1", "#22d3ee", "#f59e0b", "#10b981", "#f43f5e", "#a78bfa", "#fb923c", "#34d399"]

// Due dates are stored as ISO (YYYY-MM-DD) from the date picker and shown as
// dd/mm/yyyy. Older tasks carry free-text values like "Aug 15", shown as-is.
export function formatDue(due?: string | null): string {
  return formatDateDisplay(due)
}
