import { useEffect, useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DateField } from "@/components/ui/date-field"
import { TimeSelect } from "@/components/ui/time-select"
import { MultiSelect } from "@/components/ui/multi-select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { academicApi, devApi, teamsApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import {
  CalendarDays, CheckCircle2, Code2, FileSpreadsheet, KeyRound, Loader2, Pencil, Plus,
  RefreshCw, Search, ShieldAlert, Sparkles, Trash2, UserCog, Users, Wand2,
} from "lucide-react"

const ROLE_OPTIONS = [
  { value: "MEMBER", label: "Member" },
  { value: "SUBTEAM_MANAGER", label: "Subteam Manager" },
  { value: "TEAM_MANAGER", label: "Team Manager" },
  { value: "ORG_OWNER", label: "Organization Owner" },
  { value: "DEV", label: "Developer (hidden)" },
]

const TAB_CLASS = "shrink-0 gap-2 rounded-lg px-3.5 py-2 text-sm font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"

// Hidden developer console: CRM support tools + academic calendar setup.
// Reachable only by the DEV role; nothing here leaks into member surfaces.
export function DeveloperPage() {
  const user = useUser()
  const [tab, setTab] = useState("crm")

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="relative rounded-2xl overflow-hidden border border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary/15 flex items-center justify-center">
                <Code2 size={16} className="text-primary" />
              </div>
              <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">DEV · Hidden console</Badge>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-foreground">Developer Console</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Signed in as <strong className="text-foreground">{user.name}</strong> · this profile never appears in any member list.
            </p>
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1.5 shadow-sm">
          <TabsTrigger value="crm" className={TAB_CLASS}><UserCog size={15} /><span>CRM</span></TabsTrigger>
          <TabsTrigger value="calendar" className={TAB_CLASS}><CalendarDays size={15} /><span>Calendar</span></TabsTrigger>
        </TabsList>

        <TabsContent value="crm" className="mt-0">
          <CrmPanel />
        </TabsContent>
        <TabsContent value="calendar" className="mt-0">
          <CalendarPanel />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ─── CRM ─────────────────────────────────────────────────────────────────────

function CrmPanel() {
  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState("all")
  const [editing, setEditing] = useState<any | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const filters: Record<string, string> = {}
  if (search.trim()) filters.search = search.trim()
  if (roleFilter !== "all") filters.role = roleFilter

  const usersQuery = useCachedQuery(`dev:users:${JSON.stringify(filters)}`, () => devApi.getUsers(filters))
  const statsQuery = useCachedQuery("dev:stats", () => devApi.getStats())
  const teamsQuery = useCachedQuery("teams", () => teamsApi.getTeams())
  const users: any[] = Array.isArray(usersQuery.data) ? usersQuery.data : []
  const teams: any[] = Array.isArray(teamsQuery.data) ? teamsQuery.data : []
  const stats = statsQuery.data

  const run = async (id: string, label: string, action: () => Promise<any>) => {
    setBusy(id)
    try {
      await action()
      toast.success(label)
      usersQuery.refresh()
      statsQuery.refresh()
    } catch (e: any) {
      toast.error(e?.message || "Action failed.")
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: "Accounts", value: stats.users, Icon: Users },
            { label: "Teams", value: stats.teams, Icon: ShieldAlert },
            { label: "Trimesters", value: stats.semesters, Icon: CalendarDays },
            { label: "Announcements", value: stats.announcements, Icon: Sparkles },
            { label: "Events", value: stats.events, Icon: CalendarDays },
            { label: "Issue reports", value: stats.issues, Icon: FileSpreadsheet },
          ].map(s => (
            <Card key={s.label}>
              <CardContent className="p-3">
                <s.Icon size={13} className="text-muted-foreground" />
                <p className="text-xl font-black font-mono text-foreground mt-1">{s.value}</p>
                <p className="text-[10px] text-muted-foreground">{s.label}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><UserCog size={15} className="text-primary" /> Account CRM</CardTitle>
          <CardDescription className="text-xs">
            Reset a password, edit any account field, promote to developer or delete an account. Actions are immediate.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-48">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email, student ID, WhatsApp…" className="pl-8 h-8 text-xs" />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-40 h-8 text-xs"><SelectValue placeholder="Role" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                {ROLE_OPTIONS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => usersQuery.refresh()} disabled={usersQuery.loading}>
              <RefreshCw size={12} className={usersQuery.loading ? "animate-spin" : ""} /> Refresh
            </Button>
          </div>

          <div className="overflow-x-auto">
            {usersQuery.loading && users.length === 0 ? (
              <p className="text-xs text-muted-foreground py-8 text-center animate-pulse">Loading accounts…</p>
            ) : users.length === 0 ? (
              <p className="text-xs text-muted-foreground py-8 text-center">No accounts match.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Account</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Team</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map(u => {
                    const isSelf = u.id === (usersQuery as any).selfId
                    const saving = busy === u.id
                    return (
                      <TableRow key={u.id} className={saving ? "opacity-60" : undefined}>
                        <TableCell>
                          <p className="text-sm font-semibold text-foreground leading-none">{u.name}</p>
                          <p className="text-[10px] text-muted-foreground font-mono mt-0.5">{u.email}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant={u.role === "DEV" ? "default" : u.role === "ORG_OWNER" ? "outline" : "secondary"} className="text-[10px]">
                            {ROLE_OPTIONS.find(r => r.value === u.role)?.label || u.role}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {u.team || "—"}{u.subteams?.length ? ` · ${u.subteams.join(", ")}` : ""}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {u.isBlocked ? <Badge variant="destructive" className="text-[10px]">Blocked</Badge> : <Badge variant="success" className="text-[10px]">Active</Badge>}
                            <Badge variant="secondary" className="text-[10px]">{u.approvalStatus}</Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1 flex-wrap">
                            <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => setEditing(u)}>
                              <Pencil size={10} /> Edit
                            </Button>
                            <Button variant="outline" size="sm" className="h-7 text-xs gap-1" disabled={saving}
                              onClick={() => run(u.id, `Reset email sent to ${u.email}`, () => devApi.resetPassword(u.id))}>
                              <KeyRound size={10} /> Reset
                            </Button>
                            {u.role !== "DEV" && (
                              <Button variant="outline" size="sm" className="h-7 text-xs gap-1" disabled={saving}
                                onClick={() => run(u.id, `${u.name} is now a developer`, () => devApi.promoteToDev(u.id))}>
                                <Code2 size={10} /> Make Dev
                              </Button>
                            )}
                            <Button variant="destructive" size="sm" className="h-7 text-xs gap-1" disabled={saving}
                              onClick={() => {
                                if (!window.confirm(`Delete ${u.name} <${u.email}>? This cannot be undone.`)) return
                                run(u.id, `${u.name} deleted`, () => devApi.deleteUser(u.id))
                              }}>
                              <Trash2 size={10} />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </CardContent>
      </Card>

      <EditUserDialog
        user={editing}
        open={!!editing}
        onOpenChange={o => !o && setEditing(null)}
        teams={teams}
        onSaved={() => { usersQuery.refresh(); statsQuery.refresh() }}
      />
    </div>
  )
}

function EditUserDialog({ user, open, onOpenChange, teams, onSaved }: {
  user: any | null
  open: boolean
  onOpenChange: (open: boolean) => void
  teams: any[]
  onSaved: () => void
}) {
  const [form, setForm] = useState<any>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    if (!user) return
    setForm({
      name: user.name || "", email: user.email || "", whatsapp: user.whatsapp || "",
      batch: user.batch || "", universityEmail: user.universityEmail || "", universityId: user.universityId || "",
      role: user.role || "MEMBER", teamId: user.teamId || "", subteamIds: user.subteamIds || [],
      approvalStatus: user.approvalStatus || "APPROVED", isBlocked: !!user.isBlocked,
    })
    setError(null)
  }, [open, user])

  const set = (patch: any) => setForm((f: any) => ({ ...f, ...patch }))
  const subteamOptions = teams.find(t => t.id === form.teamId)?.subteams || []

  const save = async () => {
    if (!user) return
    setSaving(true); setError(null)
    try {
      await devApi.updateUser(user.id, {
        name: form.name, email: form.email, whatsapp: form.whatsapp, batch: form.batch,
        universityEmail: form.universityEmail, universityId: form.universityId,
        role: form.role, teamId: form.teamId || null, subteamIds: form.subteamIds,
        approvalStatus: form.approvalStatus, isBlocked: form.isBlocked,
      })
      toast.success("Account updated")
      onSaved()
      onOpenChange(false)
    } catch (e: any) {
      setError(e?.message || "Could not update the account.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">Edit account</DialogTitle>
          <DialogDescription className="text-xs">{user?.email}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { key: "name", label: "Name" },
            { key: "email", label: "Sign-in email" },
            { key: "whatsapp", label: "WhatsApp" },
            { key: "batch", label: "Batch" },
            { key: "universityEmail", label: "University email" },
            { key: "universityId", label: "University ID" },
          ].map(f => (
            <div key={f.key} className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">{f.label}</label>
              <Input value={form[f.key] || ""} onChange={e => set({ [f.key]: e.target.value })} />
            </div>
          ))}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Role</label>
            <Select value={form.role} onValueChange={v => set({ role: v })}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{ROLE_OPTIONS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Team</label>
            <Select value={form.teamId || "none"} onValueChange={v => set({ teamId: v === "none" ? "" : v, subteamIds: [] })}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No team</SelectItem>
                {teams.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-medium text-foreground">Subteams</label>
            <MultiSelect
              options={subteamOptions.map((st: any) => ({ id: st.id, name: st.name }))}
              selectedIds={form.subteamIds || []}
              onToggle={(id) => set({ subteamIds: (form.subteamIds || []).includes(id) ? form.subteamIds.filter((x: string) => x !== id) : [...(form.subteamIds || []), id] })}
              placeholder="Select subteams"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Approval status</label>
            <Select value={form.approvalStatus} onValueChange={v => set({ approvalStatus: v })}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["APPROVED", "PENDING", "REJECTED"].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Access</label>
            <button type="button" onClick={() => set({ isBlocked: !form.isBlocked })}
              className={cn("w-full h-9 rounded-md border px-3 text-xs font-medium flex items-center justify-between transition-colors",
                form.isBlocked ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400")}>
              <span>{form.isBlocked ? "Blocked" : "Active"}</span>
              {form.isBlocked ? <ShieldAlert size={13} /> : <CheckCircle2 size={13} />}
            </button>
          </div>
        </div>

        {error && <p className="text-xs text-destructive">{error}</p>}

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={saving} className="gap-1.5">
            {saving ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Calendar / academic setup ───────────────────────────────────────────────

function CalendarPanel() {
  const overviewQuery = useCachedQuery("academic:overview", () => academicApi.getOverview())
  const overview = overviewQuery.data
  const [trimester, setTrimester] = useState({ name: "", startDate: "", endDate: "", routineDeadline: "" })
  const [savingTrimester, setSavingTrimester] = useState(false)
  const [event, setEvent] = useState({ title: "", category: "ACADEMIC", startDate: "", endDate: "", startTime: "", endTime: "", description: "" })
  const [savingEvent, setSavingEvent] = useState(false)
  const [examType, setExamType] = useState("MIDTERM")
  const [examFile, setExamFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadResult, setUploadResult] = useState<any | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = () => overviewQuery.refresh()

  const createTrimester = async () => {
    if (!trimester.name || !trimester.startDate || !trimester.endDate) { setError("Trimester name, start and end date are required."); return }
    setSavingTrimester(true); setError(null)
    try {
      await academicApi.createTrimester({
        name: trimester.name,
        startDate: trimester.startDate,
        endDate: trimester.endDate,
        routineDeadline: trimester.routineDeadline || undefined,
      })
      toast.success("Trimester configured and activated")
      setTrimester({ name: "", startDate: "", endDate: "", routineDeadline: "" })
      refresh()
    } catch (e: any) { setError(e?.message || "Could not create the trimester.") }
    finally { setSavingTrimester(false) }
  }

  const activate = async (id: string) => {
    try { await academicApi.activateTrimester(id); toast.success("Trimester activated"); refresh() }
    catch (e: any) { toast.error(e?.message || "Could not activate.") }
  }

  const addEvent = async () => {
    if (!event.title || !event.startDate) { setError("Event title and start date are required."); return }
    setSavingEvent(true); setError(null)
    try {
      await academicApi.createEvent({
        title: event.title,
        description: event.description || undefined,
        category: event.category,
        startDate: event.startDate,
        endDate: event.endDate || event.startDate,
        startTime: event.startTime || undefined,
        endTime: event.endTime || undefined,
      })
      toast.success("Calendar event added")
      setEvent({ title: "", category: "ACADEMIC", startDate: "", endDate: "", startTime: "", endTime: "", description: "" })
      refresh()
    } catch (e: any) { setError(e?.message || "Could not add the event.") }
    finally { setSavingEvent(false) }
  }

  const removeEvent = async (id: string) => {
    try { await academicApi.removeEvent(id); toast.success("Calendar event removed"); refresh() }
    catch (e: any) { toast.error(e?.message || "Could not remove.") }
  }

  const autoSchedule = async () => {
    try {
      await academicApi.autoSchedule(); toast.success("Academic calendar scheduled from the active trimester"); refresh()
    } catch (e: any) { toast.error(e?.message || "Could not auto-schedule.") }
  }

  const uploadExam = async () => {
    if (!examFile) { setError("Choose an exam routine Excel file first."); return }
    setUploading(true); setError(null); setUploadResult(null)
    try {
      const result = await academicApi.uploadExamRoutine(examFile, examType)
      setUploadResult(result)
      toast.success(result.message)
      setExamFile(null)
      refresh()
    } catch (e: any) { setError(e?.message || "Could not import the exam routine.") }
    finally { setUploading(false) }
  }

  const semesters: any[] = overview?.semesters || []
  const events: any[] = overview?.events || []
  const active = overview?.activeSemester
  const sortedEvents = useMemo(() => [...events].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))), [events])

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive flex items-center justify-between gap-2">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-destructive/70 hover:text-destructive">✕</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Trimester setup */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><CalendarDays size={15} className="text-primary" /> Trimester Setup</CardTitle>
            <CardDescription className="text-xs">
              Define the yearly trimester windows. The active trimester drives routines, exams and the academic calendar.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Trimester name</label>
              <Input value={trimester.name} onChange={e => setTrimester(t => ({ ...t, name: e.target.value }))} placeholder="e.g. Fall 2026" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Start date</label>
                <DateField value={trimester.startDate} onChange={v => setTrimester(t => ({ ...t, startDate: v }))} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">End date</label>
                <DateField value={trimester.endDate} onChange={v => setTrimester(t => ({ ...t, endDate: v }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Routine upload deadline (optional)</label>
              <DateField value={trimester.routineDeadline} onChange={v => setTrimester(t => ({ ...t, routineDeadline: v }))} />
            </div>
            <Button size="sm" className="gap-1.5" onClick={createTrimester} disabled={savingTrimester}>
              {savingTrimester ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : <><Plus size={13} /> Create &amp; activate trimester</>}
            </Button>

            <div className="space-y-1.5 pt-2 border-t border-border">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Existing trimesters</p>
              {semesters.length === 0 ? (
                <p className="text-xs text-muted-foreground">None configured yet.</p>
              ) : semesters.map(s => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{s.name} {s.isActive && <span className="text-[9px] text-primary font-mono">ACTIVE</span>}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">{String(s.startDate).slice(0, 10)} → {String(s.endDate).slice(0, 10)}</p>
                  </div>
                  {!s.isActive && <Button variant="outline" size="sm" className="h-7 text-[10px]" onClick={() => activate(s.id)}>Activate</Button>}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Exam routine upload */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><FileSpreadsheet size={15} className="text-primary" /> Exam Routine Setup</CardTitle>
            <CardDescription className="text-xs">
              Upload the midterm/final exam Excel. Rows are matched to members by course (from their class routines) and become busy time in the Scheduler, heatmap and profiles.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Exam type</label>
              <Select value={examType} onValueChange={setExamType}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="MIDTERM">Midterm</SelectItem>
                  <SelectItem value="FINAL">Final</SelectItem>
                  <SelectItem value="QUIZ">Quiz / Other</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <label className="rounded-xl border-2 border-dashed border-border bg-muted/30 p-5 text-center cursor-pointer hover:bg-muted/50 transition-colors block">
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => setExamFile(e.target.files?.[0] || null)} />
              <FileSpreadsheet size={22} className="mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">{examFile ? examFile.name : "Choose exam routine Excel"}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Columns: Course, Date, Day, Time, Room (Student ID optional)</p>
            </label>

            <Button size="sm" className="gap-1.5" onClick={uploadExam} disabled={uploading || !examFile}>
              {uploading ? <><Loader2 size={13} className="animate-spin" /> Importing…</> : <><Sparkles size={13} /> Import exam routine</>}
            </Button>

            {uploadResult && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                <p className="text-xs font-semibold text-foreground">{uploadResult.message}</p>
                {uploadResult.unmatched?.length > 0 && (
                  <p className="text-[11px] text-muted-foreground">Unmatched courses: {uploadResult.unmatched.slice(0, 8).join(", ")}{uploadResult.unmatched.length > 8 ? "…" : ""}</p>
                )}
              </div>
            )}

            <div className="rounded-lg bg-muted px-3 py-2 text-[11px] text-muted-foreground">
              Rows are written into every matching member&apos;s routine for the active trimester only, so the next trimester starts clean.
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Academic calendar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><CalendarDays size={15} className="text-primary" /> Academic Calendar</CardTitle>
              <CardDescription className="text-xs">
                {active ? `Active trimester: ${active.name} (${String(active.startDate).slice(0, 10)} → ${String(active.endDate).slice(0, 10)})` : "No active trimester yet."}
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={autoSchedule} disabled={!active}>
              <Wand2 size={12} /> Auto-schedule from trimester
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Event title</label>
              <Input value={event.title} onChange={e => setEvent(v => ({ ...v, title: e.target.value }))} placeholder="e.g. Midterm week" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Category</label>
              <Select value={event.category} onValueChange={v => setEvent(e => ({ ...e, category: v }))}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["ACADEMIC", "EXAM", "HOLIDAY", "DEADLINE", "TRIMESTER"].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Start date</label>
              <DateField value={event.startDate} onChange={v => setEvent(e => ({ ...e, startDate: v }))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">End date</label>
              <DateField value={event.endDate} onChange={v => setEvent(e => ({ ...e, endDate: v }))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Start time</label>
              <TimeSelect value={event.startTime} onChange={v => setEvent(p => ({ ...p, startTime: v }))} ariaLabel="Calendar event start time" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">End time</label>
              <TimeSelect value={event.endTime} onChange={v => setEvent(p => ({ ...p, endTime: v }))} ariaLabel="Calendar event end time" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Description (optional)</label>
              <Input value={event.description} onChange={e => setEvent(v => ({ ...v, description: e.target.value }))} />
            </div>
          </div>
          <Button size="sm" className="gap-1.5" onClick={addEvent} disabled={savingEvent}>
            {savingEvent ? <><Loader2 size={13} className="animate-spin" /> Adding…</> : <><Plus size={13} /> Add calendar event</>}
          </Button>

          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Calendar events ({sortedEvents.length})</p>
            {sortedEvents.length === 0 ? (
              <p className="text-xs text-muted-foreground">No events yet. Use auto-schedule to create the standard trimester events.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-1.5">
                {sortedEvents.map(ev => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{ev.title}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">
                        {ev.startDate}{ev.endDate && ev.endDate !== ev.startDate ? ` → ${ev.endDate}` : ""}
                        {ev.startTime ? ` · ${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ""}` : ""} · {ev.category}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0" onClick={() => removeEvent(ev.id)}>
                      <Trash2 size={12} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
