import { useState, useLayoutEffect, useRef } from "react"
import { ProjectModal } from "@/components/dialogs/ProjectModal"
import { TaskModal } from "@/components/tasks/TaskModal"
import { toast } from "@/lib/toast"
import { KANBAN_COLUMNS, PRIORITY_STYLES, PROJECT_PALETTE, formatDue } from "@/lib/kanban"
import { fetchProjectsAndTasks } from "@/lib/projects"
import { Member } from "@/types/app"
import { KanbanPriority, KanbanProject, KanbanStatus, KanbanTask } from "@/types/kanban"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs } from "@/components/ui/tabs"
import { projectsApi } from "@/lib/api"
import { readCache, useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"
import { cn } from "@/lib/utils"
import { AlertCircle, Filter, Pencil, Plus } from "lucide-react"

export function ProjectsPage() {
  const user = useUser()
  const isManager = user.role === "org-owner" || user.role === "team-manager"
  const canCreateTask = user.role !== "member"
  const optionsQuery = useCachedQuery(canCreateTask ? "assign-options" : null, () => projectsApi.getAssignOptions())
  const assignOptions = optionsQuery.data ?? { members: [], subteams: [] }

  const projectsQuery = useCachedQuery("projects", fetchProjectsAndTasks)
  const [projects, setProjects] = useState<KanbanProject[]>(() => (readCache<any>("projects")?.p || []).map((p: any) => apiToProject(p)))
  const [tasks, setTasks] = useState<KanbanTask[]>(() => (readCache<any>("projects")?.t || []).map((t: any) => apiToTask(t)))
  const [error, setError] = useState<string | null>(null)

  const [activeProject, setActiveProject] = useState<string>("all")
  const [memberFilter, setMemberFilter] = useState<string>("all")
  const [dragTaskId, setDragTaskId] = useState<string | null>(null)
  const draggedTaskIdRef = useRef<string | null>(null)
  const justDraggedRef = useRef(false)
  const [dragOver, setDragOver] = useState<KanbanStatus | null>(null)
  const [dragOverPrio, setDragOverPrio] = useState<KanbanPriority | null>(null)
  const [taskModal, setTaskModal] = useState<{ open: boolean; task: KanbanTask | null; column?: KanbanStatus }>({ open: false, task: null })
  const [projectModal, setProjectModal] = useState<{ open: boolean; project: KanbanProject | null }>({ open: false, project: null })
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [view, setView] = useState<"kanban" | "list">("kanban")
  const [saving, setSaving] = useState(false)

  // ── Data comes from the cache; local state keeps optimistic edits instant ──
  const loading = projectsQuery.loading
  const loadData = () => projectsQuery.refresh()

  // Edits shown before the server confirms them. A background refetch must not
  // overwrite them with older data, so they are kept until the server agrees
  // (or they expire) and are dropped on failure.
  const pendingRef = useRef(new Map<string, { patch: Partial<KanbanTask>; expires: number }>())
  const optimistic = <T,>(id: string, patch: Partial<KanbanTask>, request: Promise<T>, successMessage?: string): Promise<T | null> => {
    pendingRef.current.set(id, { patch: { ...pendingRef.current.get(id)?.patch, ...patch }, expires: Date.now() + 15000 })
    setTasks(prev => prev.map(t => t.id === id ? { ...t, ...patch } : t))
    return request.then(result => {
      if (successMessage) toast.success(successMessage)
      return result
    }).catch(err => {
      pendingRef.current.delete(id)
      projectsQuery.refresh()
      toast.error(err?.message || "Could not update the task.")
      return null
    })
  }

  useLayoutEffect(() => {
    if (projectsQuery.data) {
      setProjects(projectsQuery.data.p.map(apiToProject))
      setTasks(projectsQuery.data.t.map(apiToTask).map(serverTask => {
        const pending = pendingRef.current.get(serverTask.id)
        if (!pending) return serverTask
        const settled = Object.keys(pending.patch).every(k =>
          JSON.stringify((serverTask as any)[k]) === JSON.stringify((pending.patch as any)[k]))
        if (settled || Date.now() > pending.expires) {
          pendingRef.current.delete(serverTask.id)
          return serverTask
        }
        return { ...serverTask, ...pending.patch }
      }))
    }
    setError(projectsQuery.error ? "Could not load projects and tasks from the database." : null)
  }, [projectsQuery.data, projectsQuery.error])

  // Permissions come from the server; these helpers decide what the UI offers
  const findTask = (id: string | null) => (id ? tasks.find(t => t.id === id) : undefined)
  const canEditTask = (t?: KanbanTask | null) => !!t && (!!t.canManage || !!(t.assigneeIds?.includes(user.id)) || t.assigneeId === user.id)
  const canEditFull = (t?: KanbanTask | null) => !!t && !!t.canManage
  const canStatusTask = (t?: KanbanTask | null) => {
    if (!t) return false
    if (user.role === "member") {
      return !!(t.assigneeIds?.includes(user.id) || t.assigneeId === user.id)
    }
    return true
  }

  // ── Serializers ──
  function apiToProject(p: any): KanbanProject {
    return { id: p.id, name: p.name, description: p.description ?? "", color: p.color ?? "#6366f1", createdAt: p.createdAt }
  }
  function apiToTask(t: any): KanbanTask {
    return {
      id: t.id, projectId: t.projectId, title: t.title, description: t.description ?? "",
      createdByName: t.createdByName ?? "",
      status: t.status as KanbanStatus, priority: t.priority as KanbanPriority,
      assignee: t.assigneeLabel || t.createdByName || user.name || "Member",
      due: t.due ?? "", tags: t.tags ?? [],
      createdAt: t.createdAt,
      assigneeId: t.assigneeId ?? null,
      assigneeIds: Array.isArray(t.assigneeIds) && t.assigneeIds.length ? t.assigneeIds : (t.assigneeId ? [t.assigneeId] : []),
      assigneeNames: Array.isArray(t.assigneeNames) && t.assigneeNames.length ? t.assigneeNames : (t.assigneeLabel ? [t.assigneeLabel] : []),
      assignedSubteamId: t.assignedSubteamId ?? null,
      assignedSubteamIds: Array.isArray(t.assignedSubteamIds) && t.assignedSubteamIds.length ? t.assignedSubteamIds : (t.assignedSubteamId ? [t.assignedSubteamId] : []),
      assignedSubteamNames: Array.isArray(t.assignedSubteamNames) ? t.assignedSubteamNames : (t.assignedSubteamName ? [t.assignedSubteamName] : []),
      subteamId: t.subteamId ?? null,
      subteamName: t.subteamName ?? "",
      teamName: t.teamName ?? "",
      canManage: !!t.permissions?.canManage,
      canChangeStatus: !!t.permissions?.canChangeStatus,
    }
  }

  // Unique assignees for supervisor filter
  const uniqueAssignees = Array.from(new Set(
    tasks.flatMap(t => t.assigneeNames?.length ? t.assigneeNames : (t.assignee ? [t.assignee] : [])).filter(Boolean)
  ))

  // Filter tasks based on project tab and supervisor member filter
  const filteredTasks = tasks.filter(t => {
    const matchesProj = activeProject === "all" || t.projectId === activeProject
    const matchesMember = memberFilter === "all"
      || (t.assigneeNames?.includes(memberFilter) ?? false)
      || t.assignee === memberFilter
    return matchesProj && matchesMember
  })

  // ── Drag & Drop Column Status (Managers only) ──
  const onDragStart = (e: React.DragEvent, taskId: string) => {
    draggedTaskIdRef.current = taskId
    justDraggedRef.current = true
    setDragTaskId(taskId)
    e.dataTransfer.effectAllowed = "move"
    e.dataTransfer.setData("text/plain", taskId)
  }

  const onDragOver = (e: React.DragEvent, col: KanbanStatus) => {
    const currentId = draggedTaskIdRef.current || dragTaskId
    if (!currentId) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    setDragOver(col)
  }

  const onDrop = async (e: React.DragEvent, col: KanbanStatus) => {
    e.preventDefault()
    const droppedId = draggedTaskIdRef.current || dragTaskId
    if (!droppedId) return
    draggedTaskIdRef.current = null
    setDragTaskId(null); setDragOver(null); setDragOverPrio(null)
    setTimeout(() => { justDraggedRef.current = false }, 100)
    // Optimistic update: show in new column immediately
    pendingRef.current.set(droppedId, { patch: { status: col }, expires: Date.now() + 15000 })
    setTasks(prev => prev.map(t => t.id === droppedId ? { ...t, status: col } : t))
    projectsApi.updateTask(droppedId, { status: col })
      .then(updated => {
        pendingRef.current.delete(droppedId)
        if (updated?.id) setTasks(prev => prev.map(t => t.id === droppedId ? apiToTask(updated) : t))
        toast.success(`Status changed to ${col}`)
      })
      .catch((e: any) => {
        pendingRef.current.delete(droppedId)
        projectsQuery.refresh()
        toast.error(e?.message || "Could not update the task status.")
      })
  }

  // ── Drag & Drop Priority Drop Target (Managers only) ──
  const onDropPriority = async (e: React.DragEvent, prio: KanbanPriority) => {
    e.preventDefault()
    if (!dragTaskId) return
    const original = tasks.find(t => t.id === dragTaskId)
    if (!original?.canManage || original.priority === prio) {
      setDragTaskId(null); setDragOver(null); setDragOverPrio(null); return
    }
    const currentId = dragTaskId
    setDragTaskId(null); setDragOver(null); setDragOverPrio(null)
    optimistic(currentId, { priority: prio }, projectsApi.updateTask(currentId, { priority: prio }))
  }

  const onDragEnd = () => { setTimeout(() => { justDraggedRef.current = false }, 100); setDragTaskId(null); setDragOver(null); setDragOverPrio(null) }

  // ── 1-Click Priority Cycle (Managers only) ──
  const cyclePriority = async (e: React.MouseEvent, task: KanbanTask) => {
    e.stopPropagation()
    if (!task.canManage) return
    const priorities: KanbanPriority[] = ["Low", "Medium", "High", "Critical"]
    const nextIdx = (priorities.indexOf(task.priority) + 1) % priorities.length
    const nextPrio = priorities[nextIdx]
    optimistic(task.id, { priority: nextPrio }, projectsApi.updateTask(task.id, { priority: nextPrio }))
  }

  // ── Quick Column Progression (Managers only) ──
  const moveTaskColumn = async (e: React.MouseEvent, task: KanbanTask, direction: "prev" | "next") => {
    e.stopPropagation()
    if (!canStatusTask(task)) return
    const colIds: KanbanStatus[] = ["Backlog", "To Do", "In Progress", "Review", "Testing", "Completed"]
    const currentIdx = colIds.indexOf(task.status)
    const newIdx = direction === "next" ? Math.min(currentIdx + 1, colIds.length - 1) : Math.max(currentIdx - 1, 0)
    if (newIdx === currentIdx) return
    const newStatus = colIds[newIdx]
    optimistic(task.id, { status: newStatus }, projectsApi.updateTask(task.id, { status: newStatus }), `Status changed to ${newStatus}`)
  }

  // ── Task CRUD ──
  const saveTask = async (task: KanbanTask) => {
    setSaving(true)
    try {
      const existing = tasks.find(t => t.id === task.id)
      if (existing) {
        const fullEdit = canEditFull(existing)
        if (!fullEdit && !canStatusTask(existing)) return
        const payload = fullEdit
          ? {
              title: task.title, description: task.description, status: task.status,
              priority: task.priority, due: task.due, tags: task.tags,
              assigneeIds: task.assigneeIds ?? [],
              assignedSubteamIds: task.assignedSubteamIds ?? [],
            }
          : (canEditTask(existing) ? {
              description: task.description, status: task.status, tags: task.tags,
            } : { status: task.status })
        const statusChanged = existing.status !== task.status
        optimistic(
          task.id,
          fullEdit ? task : { status: task.status },
          projectsApi.updateTask(task.id, payload),
          statusChanged ? `Status changed to ${task.status}` : undefined,
        ).then(updated => {
          if (updated?.id) setTasks(prev => prev.map(t => t.id === task.id ? apiToTask(updated) : t))
        })
      } else {
        if (!canCreateTask) return
        const newTask: KanbanTask = {
          ...task,
          id: task.id || "t-" + Date.now(),
          projectId: task.projectId || (activeProject !== "all" ? activeProject : (projects[0]?.id || "proj-1")),
          assignee: task.assignee || user.name || "Member",
          createdAt: new Date().toISOString(),
        }
        setTasks(prev => [...prev, newTask])
        projectsApi.createTask(newTask.projectId, {
          title: newTask.title, description: newTask.description, status: newTask.status,
          priority: newTask.priority, due: newTask.due, tags: newTask.tags,
          assigneeIds: task.assigneeIds ?? [],
          assignedSubteamIds: task.assignedSubteamIds ?? [],
          subteamId: task.subteamId ?? null,
        }).then(created => {
          if (created?.id) setTasks(prev => prev.map(t => t.id === newTask.id ? apiToTask(created) : t))
        }).catch(() => { })
      }
      setTaskModal({ open: false, task: null })
    } finally { setSaving(false) }
  }

  const deleteTask = async (id: string) => {
    if (!findTask(id)?.canManage) return
    setTasks(prev => prev.filter(t => t.id !== id))
    setConfirmDelete(null)
    setTaskModal({ open: false, task: null })
    projectsApi.deleteTask(id).catch(() => { })
  }

  // ── Project CRUD ──
  const saveProject = async (proj: KanbanProject) => {
    if (!isManager) return
    setSaving(true)
    try {
      const isExisting = projects.find(p => p.id === proj.id)
      if (isExisting) {
        setProjects(prev => prev.map(p => p.id === proj.id ? { ...proj } : p))
        projectsApi.updateProject(proj.id, { name: proj.name, description: proj.description, color: proj.color })
          .then(updated => { if (updated?.id) setProjects(prev => prev.map(p => p.id === proj.id ? apiToProject(updated) : p)) })
          .catch(() => { })
      } else {
        const newProj: KanbanProject = {
          ...proj,
          id: proj.id || "proj-" + Date.now(),
          color: proj.color || PROJECT_PALETTE[projects.length % PROJECT_PALETTE.length],
          createdAt: new Date().toISOString(),
        }
        setProjects(prev => [...prev, newProj])
        projectsApi.createProject({ name: newProj.name, description: newProj.description, color: newProj.color })
          .then(created => { if (created?.id) setProjects(prev => prev.map(p => p.id === newProj.id ? apiToProject(created) : p)) })
          .catch(() => { })
      }
      setProjectModal({ open: false, project: null })
    } finally { setSaving(false) }
  }

  const deleteProject = async (id: string) => {
    if (!isManager) return
    setProjects(prev => prev.filter(p => p.id !== id))
    setTasks(prev => prev.filter(t => t.projectId !== id))
    if (activeProject === id) setActiveProject("all")
    projectsApi.deleteProject(id).catch(() => { })
  }

  // Inline "New project" from the task modal. Only managers can create projects.
  const createProjectInline = async (name: string): Promise<KanbanProject | null> => {
    if (!isManager) return null
    try {
      const created = await projectsApi.createProject({ name })
      if (!created?.id) return null
      const proj = apiToProject(created)
      setProjects(prev => prev.some(p => p.id === proj.id) ? prev : [...prev, proj])
      return proj
    } catch {
      return null
    }
  }

  const totalByStatus = (col: KanbanStatus) => filteredTasks.filter(t => t.status === col).length

  return (
    <div className="space-y-5">
      {/* Loading / Error state */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-3">
            <div className="w-9 h-9 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            <p className="text-xs font-medium text-muted-foreground">Syncing Projects & Kanban from database...</p>
          </div>
        </div>
      )}
      {error && !loading && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-center gap-3">
          <AlertCircle size={16} className="text-destructive shrink-0" />
          <p className="text-sm text-destructive">{error}</p>
          <Button size="sm" variant="outline" className="ml-auto text-xs" onClick={loadData}>Retry</Button>
        </div>
      )}

      {!loading && (<>
        {/* Workspace Banner */}
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-primary/15 flex items-center justify-center text-primary font-bold text-xs">
              ⚡
            </div>
            <div>
              <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                Live Team Kanban Board & Sprint Tracker
                <Badge variant={isManager ? "default" : "secondary"} className="text-[9px] px-1.5 py-0">
                  {user.role === "org-owner" ? "Organization view" : user.role === "team-manager" ? "Team view" : user.role === "subteam-manager" ? "Subteam view" : "Your subteam"}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {user.role === "org-owner" && "You can see and assign every task across all teams."}
                {user.role === "team-manager" && "You can see and assign every task in your team."}
                {user.role === "subteam-manager" && "You can see and assign tasks in your subteam, and assign whole-subteam work to other subteams in your team."}
                {user.role === "member" && "You can see your subteam's tasks. You can update the tasks assigned to you."}
              </p>
            </div>
          </div>
          {uniqueAssignees.length > 1 && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground font-medium">Filter Member:</span>
              <Select value={memberFilter} onValueChange={setMemberFilter}>
                <SelectTrigger className="h-7 text-xs w-40 bg-card">
                  <SelectValue placeholder="All Members" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Members ({tasks.length})</SelectItem>
                  {uniqueAssignees.map(a => (
                    <SelectItem key={a} value={a}>{a} ({tasks.filter(t => t.assignee === a).length})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Projects & Kanban Board</h1>
            <p className="text-muted-foreground text-sm mt-0.5">
              Track engineering sprints, task priorities, and subteam milestones
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
              <button onClick={() => setView("kanban")} className={cn("px-3 py-1 rounded-md text-xs font-medium transition-all", view === "kanban" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>Board</button>
              <button onClick={() => setView("list")} className={cn("px-3 py-1 rounded-md text-xs font-medium transition-all", view === "list" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>List</button>
            </div>
            {isManager && (
              <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => setProjectModal({ open: true, project: null })} disabled={saving}>
                <Plus size={13} />New Project
              </Button>
            )}
            {canCreateTask && (
              <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => setTaskModal({ open: true, task: null, column: "To Do" })} disabled={saving}>
                <Plus size={13} />{saving ? "Saving..." : "Add Task"}
              </Button>
            )}
          </div>
        </div>

        {/* Priority Drop Target Bar (Visible when dragging a task to allow instant priority drop) */}
        {findTask(dragTaskId)?.canManage && dragTaskId && (
          <div className="rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-3 animate-in fade-in zoom-in duration-150">
            <p className="text-[11px] font-semibold text-primary mb-2 text-center uppercase tracking-wider">
              🎯 Drop onto a Priority Zone or Column Below:
            </p>
            <div className="grid grid-cols-4 gap-2">
              {(["Low", "Medium", "High", "Critical"] as KanbanPriority[]).map(prio => {
                const pStyle = PRIORITY_STYLES[prio]
                const isTarget = dragOverPrio === prio
                return (
                  <div
                    key={prio}
                    onDragOver={(e) => { e.preventDefault(); setDragOverPrio(prio) }}
                    onDragLeave={() => setDragOverPrio(null)}
                    onDrop={(e) => onDropPriority(e, prio)}
                    className={cn(
                      "rounded-lg border p-2 text-center transition-all cursor-pointer",
                      isTarget ? "border-primary bg-primary/20 scale-105 shadow-md ring-2 ring-primary/40" : "border-border/60 bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      <span className={cn("w-2 h-2 rounded-full", pStyle.dot)} />
                      <span className={cn("text-xs font-bold", pStyle.text)}>Set {prio}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Project Tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveProject("all")}
            className={cn("px-3 py-1.5 rounded-lg text-xs font-medium border transition-all", activeProject === "all" ? "bg-primary text-primary-foreground border-primary shadow-sm" : "border-border bg-muted/30 text-muted-foreground hover:text-foreground hover:bg-muted/60")}
          >
            All Projects
            <span className={cn("ml-1.5 font-mono", activeProject === "all" ? "opacity-70" : "opacity-50")}>{tasks.length}</span>
          </button>
          {projects.map(proj => (
            <div key={proj.id} className="group relative">
              <button
                onClick={() => setActiveProject(proj.id)}
                className={cn("px-3 py-1.5 rounded-lg text-xs font-medium border transition-all flex items-center gap-1.5", activeProject === proj.id ? "text-foreground border-transparent shadow-sm" : "border-border bg-muted/30 text-muted-foreground hover:text-foreground hover:bg-muted/60")}
                style={activeProject === proj.id ? { backgroundColor: proj.color + "22", borderColor: proj.color + "55" } : {}}
              >
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: proj.color }} />
                {proj.name}
                <span className="font-mono opacity-60 ml-0.5">{tasks.filter(t => t.projectId === proj.id).length}</span>
              </button>
              {isManager && (
                <button
                  onClick={() => setProjectModal({ open: true, project: proj })}
                  className="absolute -top-1.5 -right-1.5 opacity-0 group-hover:opacity-100 transition-opacity w-4 h-4 rounded-full bg-secondary border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shadow-xs"
                  title="Edit project"
                >
                  <Pencil size={8} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Stats Strip */}
        <div className="grid grid-cols-6 gap-2">
          {KANBAN_COLUMNS.map(col => (
            <div key={col.id} className={cn("rounded-lg border p-2.5 text-center", col.bg, col.border)}>
              <p className={cn("text-lg font-bold", col.color)}>{totalByStatus(col.id)}</p>
              <p className="text-[10px] text-muted-foreground font-medium">{col.label}</p>
            </div>
          ))}
        </div>

        {view === "kanban" ? (
          /* ─── Kanban Board ─── */
          <div className="flex gap-3 w-full mx-auto justify-between overflow-x-auto pb-4" style={{ minHeight: "480px" }}>
            {KANBAN_COLUMNS.map(col => {
              const colTasks = filteredTasks.filter(t => t.status === col.id)
              const isDragTarget = dragOver === col.id
              return (
                <div
                  key={col.id}
                  className={cn(
                    "rounded-xl border w-full flex-col transition-all duration-150",
                    col.bg,
                    isDragTarget ? "border-primary scale-[1.02] shadow-xl ring-2 ring-primary/30" : col.border
                  )}
                  style={{ minWidth: "230px", width: "230px", minHeight: "440px" }}
                  onDragOver={e => onDragOver(e, col.id)}
                  onDrop={e => onDrop(e, col.id)}
                  onDragLeave={() => setDragOver(null)}
                >
                  {/* Column header */}
                  <div className={cn("flex w-full items-center justify-between p-3 border-b", col.border)}>
                    <div className="flex items-center gap-1.5">
                      <span className={cn("w-2 h-2 rounded-full", col.color.replace("text-", "bg-"))} />
                      <span className={cn("text-xs font-bold uppercase tracking-wider", col.color)}>{col.label}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant="secondary" className="font-mono text-[10px] h-4 px-1">{colTasks.length}</Badge>
                      {canCreateTask && (
                        <button
                          onClick={() => setTaskModal({ open: true, task: null, column: col.id })}
                          className="w-5 h-5 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                          title={`Add task to ${col.label}`}
                        >
                          <Plus size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Task cards */}
                  <div className="flex-1 p-2 space-y-2.5 overflow-y-auto">
                    {colTasks.length === 0 && (
                      <div
                        className={cn(
                          "rounded-lg border-2 border-dashed flex items-center justify-center h-24 transition-colors",
                          isDragTarget ? "border-primary/60 bg-primary/10" : "border-border/30"
                        )}
                      >
                        <p className="text-[11px] text-muted-foreground/50 font-medium">
                          {isDragTarget ? "Drop here to move" : "No tasks in " + col.label}
                        </p>
                      </div>
                    )}

                    {colTasks.map(task => {
                      const proj = projects.find(p => p.id === task.projectId)
                      const prio = PRIORITY_STYLES[task.priority]
                      const isBeingDragged = dragTaskId === task.id

                      return (
                        <div
                          key={task.id}
                          draggable={canStatusTask(task)}
                          onDragStart={e => onDragStart(e, task.id)}
                          onDragOver={e => e.preventDefault()}
                          onDrop={e => { e.preventDefault(); onDrop(e, col.id) }}
                          onDragEnd={onDragEnd}
                          onClick={() => setTaskModal({ open: true, task }) }
                          className={cn(
                            "group rounded-xl border bg-card p-3 space-y-2 transition-all select-none shadow-xs hover:shadow-md hover:border-primary/50",
                            canStatusTask(task) ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                            isBeingDragged ? "opacity-30 scale-95 border-primary" : "opacity-100 scale-100"
                          )}
                        >
                          {/* Project + owning subteam */}
                          {(proj || task.subteamName) && (
                            <div className="flex items-center gap-1.5 min-w-0">
                              {proj && (
                                <>
                                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: proj.color }} />
                                  <span className="text-[9px] font-semibold truncate max-w-[120px]" style={{ color: proj.color }}>{proj.name}</span>
                                </>
                              )}
                              {task.subteamName && (
                                <span className="text-[9px] text-muted-foreground truncate">· {task.subteamName}</span>
                              )}
                            </div>
                          )}

                          {/* Title & Priority Pill */}
                          <div className="flex items-start justify-between gap-1.5">
                            <p className="text-xs font-semibold text-foreground leading-snug flex-1">{task.title}</p>

                            <span className={cn("flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-bold shrink-0 bg-muted/60", prio.text)}>
                              <span className={cn("w-1.5 h-1.5 rounded-full", prio.dot)} />
                              <span>{prio.label}</span>
                            </span>
                          </div>

                          {/* Description */}
                          {task.description && (
                            <p className="text-[10px] text-muted-foreground leading-relaxed line-clamp-2">{task.description}</p>
                          )}

                          {/* Tags */}
                          {task.tags.length > 0 && (
                            <div className="flex gap-1 flex-wrap">
                              {task.tags.slice(0, 3).map(tag => (
                                <span key={tag} className="px-1.5 py-0.5 rounded-md bg-muted text-[9px] text-muted-foreground font-medium">{tag}</span>
                              ))}
                            </div>
                          )}

                          {/* Card Footer with Quick Move Arrows & Assignee */}
                          <div className="flex items-center justify-between pt-1.5 border-t border-border/40 text-[10px]">
                            <div className="flex items-center gap-1.5">
                              <Avatar className="w-5 h-5">
                                <AvatarFallback className="text-[8px] font-bold bg-primary/20 text-primary">
                                  {task.assignee.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-[9px] text-muted-foreground truncate max-w-[85px]" title={task.assignee}>
                                {task.assignee}
                              </span>
                            </div>

                            <div className="flex items-center gap-0.5">
                              <span className="text-[8px] font-mono text-muted-foreground">{formatDue(task.due) || "Active"}</span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          /* ─── List View ─── */
          <div className="rounded-xl border border-border overflow-hidden bg-card">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left p-3 text-muted-foreground font-medium w-[35%]">Task</th>
                  <th className="text-left p-3 text-muted-foreground font-medium">Project</th>
                  <th className="text-left p-3 text-muted-foreground font-medium">Status</th>
                  <th className="text-left p-3 text-muted-foreground font-medium">Priority</th>
                  <th className="text-left p-3 text-muted-foreground font-medium">Assignee</th>
                  <th className="text-left p-3 text-muted-foreground font-medium">Due Date</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.length === 0 && (
                  <tr><td colSpan={6} className="text-center p-8 text-muted-foreground">No tasks found</td></tr>
                )}
                {filteredTasks.map((task, i) => {
                  const proj = projects.find(p => p.id === task.projectId)
                  const col = KANBAN_COLUMNS.find(c => c.id === task.status)
                  const prio = PRIORITY_STYLES[task.priority]

                  return (
                    <tr
                      key={task.id}
                      onClick={() => setTaskModal({ open: true, task })}
                      className={cn(
                        "border-b border-border/50 transition-colors cursor-pointer hover:bg-muted/20",
                        i % 2 === 0 ? "" : "bg-muted/10"
                      )}
                    >
                      <td className="p-3">
                        <p className="font-semibold text-foreground">{task.title}</p>
                        {task.description && <p className="text-muted-foreground mt-0.5 line-clamp-1">{task.description}</p>}
                      </td>
                      <td className="p-3">
                        {proj && (
                          <span className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: proj.color }} />
                            <span style={{ color: proj.color }} className="font-medium">{proj.name}</span>
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-semibold border", col?.bg, col?.border, col?.color)}>{task.status}</span>
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={(e) => cyclePriority(e, task)}
                          className={cn("flex items-center gap-1", task.canManage ? "cursor-pointer hover:opacity-80" : "cursor-default")}
                          title={task.canManage ? "Click to cycle priority" : "Priority"}
                        >
                          <span className={cn("w-1.5 h-1.5 rounded-full", prio.dot)} />
                          <span className={cn("font-medium", prio.text)}>{prio.label}</span>
                        </button>
                      </td>
                      <td className="p-3 text-muted-foreground font-medium">{task.assignee}</td>
                      <td className="p-3 font-mono text-muted-foreground">{formatDue(task.due) || "—"}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ─── Task Modal ─── */}
        <TaskModal
          open={taskModal.open}
          task={taskModal.task}
          defaultColumn={taskModal.column}
          projects={projects}
          defaultProjectId={activeProject !== "all" ? activeProject : projects[0]?.id || ""}
          currentUserId={user.id}
          currentUserName={user.name || "Member"}
          currentUserRole={user.role}
          canEdit={taskModal.task ? canEditFull(taskModal.task) : canCreateTask}
          canNote={taskModal.task ? canEditTask(taskModal.task) : false}
          canStatus={taskModal.task ? canStatusTask(taskModal.task) : canCreateTask}
          canAssign={taskModal.task ? !!taskModal.task.canManage : canCreateTask && user.role !== "member"}
          canDelete={!!taskModal.task?.canManage}
          assignOptions={assignOptions}
          onCreateProject={isManager ? createProjectInline : undefined}
          onSave={saveTask}
          onDelete={(id) => setConfirmDelete(id)}
          onClose={() => setTaskModal({ open: false, task: null })}
        />

        {/* ─── Project Modal ─── */}
        <ProjectModal
          open={projectModal.open}
          project={projectModal.project}
          canEdit={isManager}
          onSave={saveProject}
          onDelete={(id) => { deleteProject(id); setProjectModal({ open: false, project: null }) }}
          onClose={() => setProjectModal({ open: false, project: null })}
        />

        {/* ─── Delete Confirm Dialog ─── */}
        <Dialog open={!!confirmDelete} onOpenChange={() => setConfirmDelete(null)}>
          <DialogContent className="sm:max-w-[380px]">
            <DialogHeader>
              <DialogTitle>Delete Task</DialogTitle>
              <DialogDescription>This action cannot be undone. The task will be permanently deleted from the database.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
              <Button variant="destructive" onClick={() => confirmDelete && deleteTask(confirmDelete)}>Delete Task</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>)}
    </div>
  )
}
