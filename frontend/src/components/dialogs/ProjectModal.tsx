import { useState, useEffect } from "react"
import { PROJECT_PALETTE } from "@/lib/kanban"
import { KanbanProject } from "@/types/kanban"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Save } from "lucide-react"

export function ProjectModal({ open, project, canEdit, onSave, onDelete, onClose }: {
  open: boolean
  project: KanbanProject | null
  canEdit: boolean
  onSave: (p: KanbanProject) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const isNew = !project
  const [form, setForm] = useState<KanbanProject>({
    id: "", name: "", color: PROJECT_PALETTE[0], description: "", createdAt: new Date().toISOString(),
  })

  useEffect(() => {
    if (open) {
      if (project) {
        setForm({ ...project })
      } else {
        setForm({ id: "proj-" + Date.now(), name: "", color: PROJECT_PALETTE[0], description: "", createdAt: new Date().toISOString() })
      }
    }
  }, [open, project])

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{isNew ? "Create New Project" : "Edit Project"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Project Name <span className="text-destructive">*</span></label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Rover Navigation System" className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Description</label>
            <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Brief description..." />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Color</label>
            <div className="flex gap-2 flex-wrap">
              {PROJECT_PALETTE.map(c => (
                <button
                  key={c}
                  onClick={() => setForm(f => ({ ...f, color: c }))}
                  className={cn("w-7 h-7 rounded-full border-2 transition-all", form.color === c ? "border-foreground scale-110 shadow-md" : "border-transparent hover:scale-105")}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>
        <DialogFooter className="gap-2 flex-row">
          {!isNew && canEdit && (
            <Button variant="destructive" size="sm" className="mr-auto text-xs" onClick={() => onDelete(form.id)}>Delete</Button>
          )}
          <Button variant="ghost" size="sm" className="text-xs" onClick={onClose}>Cancel</Button>
          {canEdit && (
            <Button size="sm" className="text-xs" onClick={() => { if (form.name.trim()) onSave({ ...form, name: form.name.trim() }) }} disabled={!form.name.trim()}>
              {isNew ? "Create Project" : "Save Changes"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
