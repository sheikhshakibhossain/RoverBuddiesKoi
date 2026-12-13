import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DateField } from "@/components/ui/date-field"
import { TimeSelect } from "@/components/ui/time-select"
import { announcementsApi } from "@/lib/api"
import { useUserCtx } from "@/lib/user-context"
import { Bell, Loader2, Megaphone } from "lucide-react"

const EMPTY = { title: "", message: "", date: "", startTime: "", endTime: "", teamId: "all", subteamId: "all" }

// Manager tool: post a notice (text only, or with a date/time so it also
// becomes an event in every member's My Space).
export function AnnouncementDialog({
  open,
  onOpenChange,
  onSaved,
  teams = [],
  editing = null,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: () => void
  teams?: { id: string; name: string; subteams?: { id: string; name: string }[] }[]
  editing?: any | null
}) {
  const { user } = useUserCtx()
  const [form, setForm] = useState({ ...EMPTY })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canPickTeam = user.role === "org-owner" || user.role === "dev"

  useEffect(() => {
    if (!open) return
    if (editing) {
      setForm({
        title: editing.title || "",
        message: editing.message || "",
        date: editing.date || "",
        startTime: editing.startTime || "",
        endTime: editing.endTime || "",
        teamId: editing.teamId || "all",
        subteamId: editing.subteamId || "all",
      })
    } else {
      setForm({ ...EMPTY })
    }
    setError(null)
  }, [open, editing])

  const subteamOptions = form.teamId === "all"
    ? teams.flatMap(t => t.subteams || [])
    : teams.find(t => t.id === form.teamId)?.subteams || []

  const submit = async () => {
    if (!form.title.trim()) { setError("Add a title."); return }
    if (!form.message.trim()) { setError("Add the notice text."); return }
    if (form.startTime && form.endTime && form.endTime <= form.startTime) { setError("End time must be after start time."); return }
    setSaving(true); setError(null)
    try {
      const payload = {
        title: form.title.trim(),
        message: form.message.trim(),
        date: form.date || undefined,
        startTime: form.startTime || undefined,
        endTime: form.endTime || undefined,
        teamId: canPickTeam && form.teamId !== "all" ? form.teamId : undefined,
        subteamId: canPickTeam && form.subteamId !== "all" ? form.subteamId : undefined,
      }
      if (editing) await announcementsApi.update(editing.id, payload)
      else await announcementsApi.create(payload)
      onSaved?.()
      onOpenChange(false)
    } catch (e: any) {
      setError(e?.message || "Could not save the announcement.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-1">
            <Megaphone size={20} />
          </div>
          <DialogTitle className="text-base font-bold">{editing ? "Edit Announcement" : "Set Announcement"}</DialogTitle>
          <DialogDescription className="text-xs">
            The notice appears on every member&apos;s dashboard and in their notifications. Add a date and time to also list it as an event.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Title</label>
            <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Lab closed on Friday" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Notice</label>
            <textarea
              value={form.message}
              onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
              placeholder="Write the notice. Text only is fine."
              rows={4}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-y"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Date (optional)</label>
              <DateField value={form.date} onChange={v => setForm(f => ({ ...f, date: v }))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Start time</label>
              <TimeSelect value={form.startTime} onChange={v => setForm(f => ({ ...f, startTime: v }))} ariaLabel="Announcement start time" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">End time</label>
              <TimeSelect value={form.endTime} onChange={v => setForm(f => ({ ...f, endTime: v }))} ariaLabel="Announcement end time" />
            </div>
          </div>

          {canPickTeam && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Team</label>
                <Select value={form.teamId} onValueChange={v => setForm(f => ({ ...f, teamId: v, subteamId: "all" }))}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Everyone (Org-wide)</SelectItem>
                    {teams.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Subteam</label>
                <Select value={form.subteamId} onValueChange={v => setForm(f => ({ ...f, subteamId: v }))}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All subteams</SelectItem>
                    {subteamOptions.map(st => <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {form.date && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
              <Bell size={12} className="text-primary" /> This announcement will also appear as an event in My Space.
            </p>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={submit} disabled={saving} className="gap-1.5">
            {saving ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : <><Megaphone size={13} /> {editing ? "Save" : "Publish"}</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
