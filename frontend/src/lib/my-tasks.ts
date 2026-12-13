import { fetchProjectsAndTasks } from "@/lib/projects"
import { useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"

// Tasks assigned to the current user, from the same cached board data the Kanban page uses.
// A task counts as "mine" only when it is assigned directly to me.
export function useMyTasks() {
  const user = useUser()
  const query = useCachedQuery("projects", fetchProjectsAndTasks)
  const projects: any[] = query.data?.p ?? []
  const all: any[] = query.data?.t ?? []
  const isDirect = (t: any) =>
    (Array.isArray(t.assigneeIds) && t.assigneeIds.includes(user.id)) ||
    t.assigneeId === user.id ||
    // Legacy/seeded tasks carry only the assignee's name, no id
    ((!Array.isArray(t.assigneeIds) || t.assigneeIds.length === 0) && !t.assigneeId && t.assigneeLabel === user.name)
  const mine: any[] = all.filter(isDirect)
  const pending = mine.filter(t => t.status !== "Completed")
  return {
    projects,
    mine,
    pending,
    counts: {
      pending: pending.length,
      inProgress: mine.filter(t => t.status === "In Progress").length,
      completed: mine.filter(t => t.status === "Completed").length,
      total: mine.length,
    },
    loading: query.loading,
    error: query.error,
    refresh: query.refresh,
  }
}

export const PRIORITY_ORDER: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 }
