import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DateField } from "@/components/ui/date-field"
import { TimeSelect } from "@/components/ui/time-select"
import { MultiSelect } from "@/components/ui/multi-select"
import { membersApi, eventsApi, teamsApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUserCtx } from "@/lib/user-context"
import { CalendarPlus, Loader2, MapPin, Plus, Trash2, Users } from "lucide-react"

type EventDate = { date: string; startTime: string; endTime: string }

const emptyDate = (): EventDate => ({ date: "", startTime: "", endTime: "" })

function splitLocalInput(iso?: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return { date: "", time: "" }
  const pad = (n: number) => String(n).padStart(2, "0")
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

// Manager tool: create a team event (campus day, outside competition…) with
// one or many dates, a member list, and an optional self check-in.
export function EventDialog({
  open,
  onOpenChange,
  onSaved,
  editing = null,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: () => void
  editing?: any | null
}) {
  const { user } = useUserCtx()
  const membersQuery = useCachedQuery(open ? "members:{}" : null, () => membersApi.getMembers())
  const teamsQuery = useCachedQuery(open ? "teams" : null, () => teamsApi.getTeams())
  const members: any[] = Array.isArray(membersQuery.data) ? membersQuery.data : []
  const teams: any[] = Array.isArray(teamsQuery.data) ? teamsQuery.data : []

  const [name, setName] = useState("")
  const [dates, setDates] = useState<EventDate[]>([emptyDate()])
  const [location, setLocation] = useState("")
  const [description, setDescription] = useState("")
  const [checkinDate, setCheckinDate] = useState("")
  const [checkinTime, setCheckinTime] = useState("")
  const [allowCheckin, setAllowCheckin] = useState(true)
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [teamId, setTeamId] = useState("all")
  const [subteamId, setSubteamId] = useState("all")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canPickTeam = user.role === "org-owner" || user.role === "dev"

  useEffect(() => {
    if (!open) return
    if (editing) {
      setName(editing.name || "")
      setDates((editing.dates || []).length ? editing.dates.map((d: any) => ({ date: d.date || "", startTime: d.startTime || "", endTime: d.endTime || "" })) : [emptyDate()])
      setLocation(editing.location || "")
      setDescription(editing.description || "")
      const deadline = splitLocalInput(editing.checkinDeadline)
      setCheckinDate(deadline.date)
      setCheckinTime(deadline.time)
      setAllowCheckin(editing.allowCheckin !== false)
      setMemberIds(editing.memberIds || [])
      setTeamId(editing.teamId || "all")
      setSubteamId(editing.subteamId || "all")
    } else {
      setName(""); setDates([emptyDate()]); setLocation(""); setDescription("")
      setCheckinDate(""); setCheckinTime(""); setAllowCheckin(true); setMemberIds([]); setTeamId("all"); setSubteamId("all")
    }
    setError(null)
  }, [open, editing])

  const subteamOptions = teamId === "all"
    ? teams.flatMap(t => t.subteams || [])
    : teams.find(t => t.id === teamId)?.subteams || []

  const memberOptions = useMemo(() => members.map(m => ({
    id: m.id,
    name: m.name,
    meta: [m.team, ...(m.subteams || [])].filter(Boolean).join(" · "),
  })), [members])

  const toggleMember = (id: string) =>
    setMemberIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])

  const updateDate = (i: number, patch: Partial<EventDate>) =>
    setDates(ds => ds.map((d, idx) => idx === i ? { ...d, ...patch } : d))

  const submit = async () => {
    const cleanDates = dates.filter(d => d.date).map(d => ({
      date: d.date,
      ...(d.startTime ? { startTime: d.startTime } : {}),
      ...(d.endTime ? { endTime: d.endTime } : {}),
    }))
    if (!name.trim()) { setError("Event name is required."); return }
    if (!location.trim()) { setError("Location is required."); return }
    if (cleanDates.length === 0) { setError("Add at least one event date."); return }

    setSaving(true); setError(null)
    try {
      const payload = {
        name: name.trim(),
        dates: cleanDates,
        location: location.trim(),
        description: description.trim(),
        checkinDeadline: checkinDate ? new Date(`${checkinDate}T${checkinTime || "23:59"}`).toISOString() : null,
        allowCheckin,
        memberIds,
        ...(canPickTeam ? {
          teamId: teamId !== "all" ? teamId : null,
          subteamId: subteamId !== "all" ? subteamId : null,
        } : {}),
      }
      if (editing) await eventsApi.update(editing.id, payload as any)
      else await eventsApi.create(payload as any)
      onSaved?.()
      onOpenChange(false)
    } catch (e: any) {
      setError(e?.message || "Could not save the event.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mb-1">
            <CalendarPlus size={20} />
          </div>
          <DialogTitle className="text-base font-bold">{editing ? "Edit Event" : "Add Event"}</DialogTitle>
          <DialogDescription className="text-xs">
            Team events on campus or outside. Members on the list get it as an individual item in My Space and can check in before the deadline.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Event name</label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. National Rover Championship" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">Date &amp; time <span className="text-muted-foreground font-normal">(multiple days allowed)</span></label>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => setDates(ds => [...ds, emptyDate()])}>
                <Plus size={11} /> Add day
              </Button>
            </div>
            {dates.map((d, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_1fr_auto] gap-2 items-center">
                <DateField value={d.date} onChange={v => updateDate(i, { date: v })} />
                <TimeSelect value={d.startTime} onChange={v => updateDate(i, { startTime: v })} ariaLabel="Start time" />
                <TimeSelect value={d.endTime} onChange={v => updateDate(i, { endTime: v })} ariaLabel="End time" />
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" disabled={dates.length === 1}
                  onClick={() => setDates(ds => ds.filter((_, idx) => idx !== i))}>
                  <Trash2 size={13} />
                </Button>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground flex items-center gap-1.5"><MapPin size={12} /> Location</label>
            <Input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. UIU Permanent Campus, Auditorium" />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Description</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
              placeholder="What is happening at this event?"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Check-in deadline</label>
              <div className="flex items-center gap-1.5">
                <DateField value={checkinDate} onChange={setCheckinDate} className="flex-1" />
                <TimeSelect value={checkinTime} onChange={setCheckinTime} ariaLabel="Check-in deadline time" />
              </div>
              <p className="text-[10px] text-muted-foreground">Date is dd/mm/yyyy. Leave empty for no deadline.</p>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Self check-in</label>
              <button
                type="button"
                onClick={() => setAllowCheckin(v => !v)}
                className={`w-full h-9 rounded-md border px-3 text-xs font-medium flex items-center justify-between transition-colors ${allowCheckin ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-border bg-muted text-muted-foreground"}`}
              >
                <span>{allowCheckin ? "Members can check in (yes / no)" : "Members cannot check in"}</span>
                <span className={`w-8 h-4 rounded-full relative transition-colors ${allowCheckin ? "bg-emerald-500" : "bg-muted-foreground/40"}`}>
                  <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${allowCheckin ? "left-4" : "left-0.5"}`} />
                </span>
              </button>
            </div>
          </div>

          {canPickTeam && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Team</label>
                <Select value={teamId} onValueChange={v => { setTeamId(v); setSubteamId("all") }}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Everyone (Org-wide)</SelectItem>
                    {teams.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Subteam</label>
                <Select value={subteamId} onValueChange={setSubteamId}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All subteams</SelectItem>
                    {subteamOptions.map((st: any) => <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground flex items-center gap-1.5"><Users size={12} /> Members going</label>
            <MultiSelect
              options={memberOptions}
              selectedIds={memberIds}
              onToggle={toggleMember}
              onClear={() => setMemberIds([])}
              placeholder="Select members for this event"
              searchPlaceholder="Search members…"
            />
            <p className="text-[10px] text-muted-foreground">
              Anyone on this list sees the event as an individual item in My Space. You can add members later too.
            </p>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={submit} disabled={saving} className="gap-1.5">
            {saving ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : <><CalendarPlus size={13} /> {editing ? "Save event" : "Create event"}</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
