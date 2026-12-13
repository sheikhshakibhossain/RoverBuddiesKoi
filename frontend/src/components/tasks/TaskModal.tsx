import { useState, useEffect } from "react"
import { KANBAN_COLUMNS, PRIORITY_STYLES } from "@/lib/kanban"
import { UserRole } from "@/lib/user-context"
import { AssignOptions, KanbanPriority, KanbanProject, KanbanStatus, KanbanTask } from "@/types/kanban"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MultiSelect, MultiSelectOption } from "@/components/ui/multi-select"
import { DateField } from "@/components/ui/date-field"
import { formatDateDisplay, isIsoDate } from "@/lib/date"
import { cn } from "@/lib/utils"
import { Layers, Pencil, Plus, Save, Users, X } from "lucide-react"

export function TaskModal({ open, task, defaultColumn, projects, defaultProjectId, currentUserId, currentUserName, currentUserRole, presetAssignee, canEdit, canNote = false, canStatus, canAssign, canDelete, assignOptions, onCreateProject, onSave, onDelete, onClose }: {
  open: boolean
  task: KanbanTask | null
  defaultColumn?: KanbanStatus
  projects: KanbanProject[]
  defaultProjectId: string
  currentUserId: string
  currentUserName: string
  currentUserRole: UserRole
  presetAssignee?: { id: string; name: string }
  canEdit: boolean
  // Description and tags only (regular assignees)
  canNote?: boolean
  canStatus: boolean
  canAssign: boolean
  canDelete: boolean
  assignOptions: AssignOptions
  onCreateProject?: (name: string) => Promise<KanbanProject | null>
  onSave: (t: KanbanTask) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const isNew = !task
  const isSubteamManager = currentUserRole === "subteam-manager"

  // Subteam managers can only work inside the subteam(s) they manage; the
  // backend enforces this too, the UI just auto-selects and locks them.
  const lockedSubteamIds = isSubteamManager
    ? (assignOptions.lockedSubteamIds?.length ? assignOptions.lockedSubteamIds : assignOptions.subteams.map(st => st.id))
    : []
  const lockedKey = lockedSubteamIds.join(",")
  const firstProjectId = projects[0]?.id || ""

  const [form, setForm] = useState<KanbanTask>({
    id: "", projectId: defaultProjectId, title: "", description: "",
    status: defaultColumn || "To Do", priority: "Medium", assignee: "",
    due: "", tags: [], createdAt: new Date().toISOString(),
    assigneeId: null, assigneeIds: [], assignedSubteamId: null, assignedSubteamIds: [], subteamId: null,
  })
  const [tagInput, setTagInput] = useState("")
  const [createdProjects, setCreatedProjects] = useState<KanbanProject[]>([])
  const [showNewProject, setShowNewProject] = useState(false)
  const [newProjectName, setNewProjectName] = useState("")
  const [creatingProject, setCreatingProject] = useState(false)

  const projectOptions = [
    ...projects,
    ...createdProjects.filter(cp => !projects.some(p => p.id === cp.id)),
  ]

  useEffect(() => {
    if (open) {
      if (task) {
        const assigneeIds = task.assigneeIds?.length ? task.assigneeIds : task.assigneeId ? [task.assigneeId] : []
        const assignedSubteamIds = task.assignedSubteamIds?.length ? task.assignedSubteamIds : task.assignedSubteamId ? [task.assignedSubteamId] : []
        setForm({ ...task, assigneeIds, assignedSubteamIds })
      } else {
        const assigneeIds = presetAssignee ? [presetAssignee.id] : []
        const assignedSubteamIds = lockedSubteamIds
        setForm({
          id: "t-" + Date.now(),
          projectId: defaultProjectId || firstProjectId || "",
          title: "", description: "",
          status: defaultColumn || "To Do", priority: "Medium",
          assignee: presetAssignee?.name ?? "",
          due: "", tags: [],
          createdAt: new Date().toISOString(),
          assigneeId: presetAssignee?.id ?? null, assigneeIds,
          assignedSubteamId: assignedSubteamIds[0] ?? null, assignedSubteamIds,
          subteamId: null,
        })
      }
      setTagInput("")
      setShowNewProject(false)
      setNewProjectName("")
    }
  }, [open, task, defaultColumn, defaultProjectId, currentUserId, currentUserName, presetAssignee?.id, firstProjectId, lockedKey])

  // Assign options load asynchronously; fill the locked subteam(s) once ready.
  useEffect(() => {
    if (!open || task || !isSubteamManager || lockedSubteamIds.length === 0) return
    setForm(f => {
      if ((f.assignedSubteamIds?.length ?? 0) > 0) return f
      return { ...f, assignedSubteamIds: lockedSubteamIds, assignedSubteamId: lockedSubteamIds[0] }
    })
  }, [open, task, isSubteamManager, lockedKey])

  const noteEditable = canEdit || canNote

  const set = (k: keyof KanbanTask, v: any) => {
    if (k === "status") {
      if (!canStatus) return
    } else if (k === "description" || k === "tags") {
      if (!noteEditable) return
    } else if (!canEdit) return
    setForm(f => ({ ...f, [k]: v }))
  }

  const addTag = () => {
    if (!noteEditable) return
    const t = tagInput.trim()
    if (t && !(form.tags || []).includes(t)) set("tags", [...form.tags, t])
    setTagInput("")
  }
  const removeTag = (tag: string) => {
    if (!noteEditable) return
    set("tags", form.tags.filter(t => t !== tag))
  }

  // ── Assignment helpers ──
  const memberNameById = new Map<string, string>()
  assignOptions.members.forEach(m => memberNameById.set(m.id, m.name))
  ;(task?.assigneeIds ?? []).forEach((id, i) => {
    if (!memberNameById.has(id)) memberNameById.set(id, task?.assigneeNames?.[i] ?? "Member")
  })
  ;(form.assigneeIds ?? []).forEach(id => {
    if (!memberNameById.has(id)) memberNameById.set(id, id === currentUserId ? currentUserName : "Member")
  })

  const subteamNameById = new Map<string, string>()
  assignOptions.subteams.forEach(st => subteamNameById.set(st.id, st.name))
  ;(task?.assignedSubteamIds ?? []).forEach((id, i) => {
    if (!subteamNameById.has(id)) subteamNameById.set(id, task?.assignedSubteamNames?.[i] ?? "Subteam")
  })

  const subteamLabel = (ids?: string[]) => {
    const names = (ids ?? []).map(id => subteamNameById.get(id) ?? "Subteam")
    if (names.length === 1) return `${names[0]} team`
    if (names.length > 1) return `${names.join(", ")} teams`
    return "Unassigned"
  }

  const selectedAssigneeIds = form.assigneeIds ?? []
  const selectedSubteamIds = form.assignedSubteamIds ?? []
  const displayAssignment = selectedAssigneeIds.length > 0
    ? selectedAssigneeIds.map(id => memberNameById.get(id) ?? "Member").join(", ")
    : selectedSubteamIds.length > 0
      ? subteamLabel(selectedSubteamIds)
      : (form.assignee || "Unassigned")

  const toggleAssignee = (id: string) => {
    if (!canAssign) return
    const next = selectedAssigneeIds.includes(id)
      ? selectedAssigneeIds.filter(x => x !== id)
      : [...selectedAssigneeIds, id]
    setForm(f => ({
      ...f,
      assigneeIds: next,
      assigneeId: next[0] ?? null,
      assignee: next.length > 0 ? next.map(x => memberNameById.get(x) ?? "Member").join(", ") : subteamLabel(f.assignedSubteamIds),
    }))
  }

  const toggleSubteam = (id: string) => {
    if (!canAssign || isSubteamManager) return
    const next = selectedSubteamIds.includes(id)
      ? selectedSubteamIds.filter(x => x !== id)
      : [...selectedSubteamIds, id]
    setForm(f => ({
      ...f,
      assignedSubteamIds: next,
      assignedSubteamId: next[0] ?? null,
      assignee: (f.assigneeIds?.length ?? 0) > 0
        ? (f.assigneeIds ?? []).map(x => memberNameById.get(x) ?? "Member").join(", ")
        : subteamLabel(next),
    }))
  }

  const clearAssignees = () => {
    if (!canAssign) return
    setForm(f => ({
      ...f,
      assigneeIds: [],
      assigneeId: null,
      assignee: subteamLabel(f.assignedSubteamIds),
    }))
  }

  const clearSubteams = () => {
    if (!canAssign || isSubteamManager) return
    setForm(f => ({
      ...f,
      assignedSubteamIds: [],
      assignedSubteamId: null,
      assignee: (f.assigneeIds?.length ?? 0) > 0
        ? (f.assigneeIds ?? []).map(x => memberNameById.get(x) ?? "Member").join(", ")
        : "Unassigned",
    }))
  }

  // Dropdown options: the role-scoped lists plus any existing assignment that
  // falls outside the current user's scope, so nothing silently disappears.
  const teamOptions: MultiSelectOption[] = [
    ...assignOptions.subteams.map(st => ({ id: st.id, name: st.name, meta: st.teamName })),
    ...selectedSubteamIds
      .filter(id => !assignOptions.subteams.some(st => st.id === id))
      .map(id => ({ id, name: subteamNameById.get(id) ?? "Subteam", meta: "already assigned" })),
  ]

  const personOptions: MultiSelectOption[] = [
    ...assignOptions.members.map(m => ({
      id: m.id,
      name: m.id === currentUserId ? `${m.name} (you)` : m.name,
      meta: m.subteamIds
        .map(id => subteamNameById.get(id))
        .filter((name): name is string => !!name)
        .join(", ") || undefined,
    })),
    ...selectedAssigneeIds
      .filter(id => !assignOptions.members.some(m => m.id === id))
      .map(id => ({ id, name: memberNameById.get(id) ?? "Member", meta: "already assigned" })),
  ]

  // Subteam managers cannot change the assigned subteams at all.
  const teamLockedIds = isSubteamManager ? selectedSubteamIds : []

  const handleSave = () => {
    if (!canEdit && !canNote && !canStatus) return
    if (canEdit && !form.title.trim()) return
    onSave({ ...form, title: form.title.trim() })
  }

  const createProject = async () => {
    if (!onCreateProject || !newProjectName.trim()) return
    setCreatingProject(true)
    try {
      const created = await onCreateProject(newProjectName.trim())
      if (created) {
        setCreatedProjects(prev => [...prev, created])
        setForm(f => ({ ...f, projectId: created.id }))
        setShowNewProject(false)
        setNewProjectName("")
      }
    } finally {
      setCreatingProject(false)
    }
  }

  const colMeta = KANBAN_COLUMNS.find(c => c.id === form.status)
  const currentProj = projectOptions.find(p => p.id === form.projectId)
  const prioMeta = PRIORITY_STYLES[form.priority]
  const readOnly = !canEdit

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isNew ? (
              <><Plus size={16} className="text-primary" />New Task</>
            ) : canEdit ? (
              <><Pencil size={16} className="text-primary" />Edit Task</>
            ) : (
              <><Layers size={16} className="text-primary" />Task Details</>
            )}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* Assigned by */}
          {!isNew && task?.createdByName && (
            <p className="text-[11px] text-muted-foreground">
              Assigned by <span className="font-medium text-foreground">{task.createdByName}</span>
            </p>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Task Title {canEdit && <span className="text-destructive">*</span>}</label>
            {!readOnly ? (
              <Input value={form.title} onChange={e => set("title", e.target.value)} placeholder="What needs to be done?" className="text-sm font-medium" onKeyDown={e => e.key === "Enter" && handleSave()} />
            ) : (
              <p className="text-sm font-semibold text-foreground bg-muted/30 p-2.5 rounded-md">{form.title}</p>
            )}
          </div>
          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Description</label>
            {noteEditable ? (
              <textarea
                value={form.description}
                onChange={e => set("description", e.target.value)}
                placeholder="Add more details..."
                rows={2}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
              />
            ) : (
              <p className="text-xs text-muted-foreground bg-muted/20 p-2.5 rounded-md leading-relaxed">{form.description || "No description provided."}</p>
            )}
          </div>
          {/* Row: Project + Status */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Project</label>
              {!readOnly ? (
                <Select value={form.projectId} onValueChange={v => {
                  if (v === "__new__") { setShowNewProject(true); return }
                  set("projectId", v)
                }}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select project" /></SelectTrigger>
                  <SelectContent>
                    {projectOptions.map(p => (
                      <SelectItem key={p.id} value={p.id}>
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
                          {p.name}
                        </span>
                      </SelectItem>
                    ))}
                    {onCreateProject && (
                      <SelectItem value="__new__">
                        <span className="flex items-center gap-1.5 text-primary">
                          <Plus size={12} /> New project…
                        </span>
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              ) : (
                <div className="h-8 flex items-center gap-1.5 px-2 rounded-md bg-muted/30 border border-border text-xs">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: currentProj?.color || "#6366f1" }} />
                  <span className="font-medium">{currentProj?.name || "General"}</span>
                </div>
              )}
              {!readOnly && showNewProject && (
                <div className="flex items-center gap-1.5 pt-1">
                  <Input
                    autoFocus
                    value={newProjectName}
                    onChange={e => setNewProjectName(e.target.value)}
                    placeholder="New project name"
                    className="h-8 text-xs"
                    onKeyDown={e => {
                      if (e.key === "Enter") { e.preventDefault(); createProject() }
                      if (e.key === "Escape") { setShowNewProject(false); setNewProjectName("") }
                    }}
                  />
                  <Button size="sm" className="h-8 text-xs px-2" onClick={createProject} disabled={!newProjectName.trim() || creatingProject}>
                    {creatingProject ? "..." : "Add"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 text-xs px-1.5" onClick={() => { setShowNewProject(false); setNewProjectName("") }}>
                    <X size={12} />
                  </Button>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Status</label>
              {canStatus ? (
                <Select value={form.status} onValueChange={v => set("status", v as KanbanStatus)}>
                  <SelectTrigger className={cn("h-8 text-xs border", colMeta?.border, colMeta?.bg)} style={{ color: "inherit" }}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KANBAN_COLUMNS.map(c => (
                      <SelectItem key={c.id} value={c.id}><span className={c.color}>{c.label}</span></SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className={cn("h-8 flex items-center px-2.5 rounded-md border text-xs font-semibold", colMeta?.bg, colMeta?.border, colMeta?.color)}>
                  {form.status}
                </div>
              )}
            </div>
          </div>
          {/* Row: Priority + Due Date */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Priority</label>
              {!readOnly ? (
                <Select value={form.priority} onValueChange={v => set("priority", v as KanbanPriority)}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(["Low", "Medium", "High", "Critical"] as KanbanPriority[]).map(p => (
                      <SelectItem key={p} value={p}>
                        <span className="flex items-center gap-1.5">
                          <span className={cn("w-1.5 h-1.5 rounded-full", PRIORITY_STYLES[p].dot)} />
                          <span className={PRIORITY_STYLES[p].text}>{p}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="h-8 flex items-center gap-1.5 px-2 rounded-md bg-muted/30 border border-border text-xs">
                  <span className={cn("w-2 h-2 rounded-full", prioMeta.dot)} />
                  <span className={cn("font-medium", prioMeta.text)}>{prioMeta.label}</span>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Due Date</label>
              {!readOnly ? (
                <>
                  <DateField
                    id="task-due-date"
                    value={isIsoDate(form.due) ? form.due : ""}
                    onChange={iso => set("due", iso)}
                    inputClassName="h-8 text-xs"
                  />
                  {form.due && !isIsoDate(form.due) && (
                    <p className="text-[10px] text-muted-foreground">Saved as &ldquo;{form.due}&rdquo; — pick a date to replace it.</p>
                  )}
                </>
              ) : (
                <div className="h-8 flex items-center px-2 rounded-md bg-muted/30 border border-border text-xs font-mono text-muted-foreground">
                  {formatDateDisplay(form.due) || "—"}
                </div>
              )}
            </div>
          </div>

          {/* Assignment: teams + people (multi-select) */}
          <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Users size={13} className="text-primary" />
              Assignment
              {!canAssign && <span className="text-[10px] font-normal text-muted-foreground">(read-only)</span>}
            </div>

            {/* Select team(s) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-muted-foreground">Select Team</label>
                <span className="text-[10px] text-muted-foreground">
                  {isSubteamManager ? "Locked to your subteam" : `${selectedSubteamIds.length} selected`}
                </span>
              </div>
              <MultiSelect
                options={teamOptions}
                selectedIds={selectedSubteamIds}
                onToggle={toggleSubteam}
                onClear={isSubteamManager ? undefined : clearSubteams}
                disabled={!canAssign}
                lockedIds={teamLockedIds}
                placeholder="Choose team(s)…"
                searchPlaceholder="Search teams…"
                emptyText="No teams available."
                noResultsText="No matching teams."
              />
            </div>

            {/* Select person(s) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-muted-foreground">Select Person</label>
                <span className="text-[10px] text-muted-foreground">
                  optional &middot; {selectedAssigneeIds.length} selected
                </span>
              </div>
              <MultiSelect
                options={personOptions}
                selectedIds={selectedAssigneeIds}
                onToggle={toggleAssignee}
                onClear={clearAssignees}
                disabled={!canAssign}
                placeholder="Choose people…"
                searchPlaceholder="Search people…"
                emptyText="No people available."
                noResultsText="No matching people."
              />
            </div>

            <p className="text-[10px] text-muted-foreground border-t border-border/60 pt-2">
              Current: <span className="font-medium text-foreground">{displayAssignment}</span>
            </p>
          </div>

          {/* Tags */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Tags</label>
            {noteEditable && (
              <div className="flex gap-1.5">
                <Input value={tagInput} onChange={e => setTagInput(e.target.value)} placeholder="Add tag..." className="h-8 text-xs flex-1" onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addTag())} />
                <Button size="sm" variant="outline" className="h-8 text-xs px-2" onClick={addTag}>Add</Button>
              </div>
            )}
            {form.tags.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {form.tags.map(tag => (
                  <span key={tag} className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted text-[10px] text-muted-foreground font-medium">
                    {tag}
                    {noteEditable && (
                      <button onClick={() => removeTag(tag)} className="text-muted-foreground hover:text-destructive transition-colors"><X size={9} /></button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <DialogFooter className="gap-2 flex-row">
          {canDelete && !isNew && (
            <Button variant="destructive" size="sm" className="mr-auto text-xs" onClick={() => onDelete(form.id)}>Delete</Button>
          )}
          <Button variant="ghost" size="sm" className="text-xs ml-auto" onClick={onClose}>Close</Button>
          {(canEdit || canNote || canStatus) && (
            <Button size="sm" className="text-xs gap-1.5" onClick={handleSave} disabled={canEdit && !form.title.trim()}>
              <Save size={12} />{isNew ? "Create Task" : "Save Changes"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
