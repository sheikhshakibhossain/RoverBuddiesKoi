import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { announcementsApi, eventsApi, academicApi, projectsApi, routinesApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { KANBAN_COLUMNS, PRIORITY_STYLES, formatDue } from "@/lib/kanban"
import { PRIORITY_ORDER, useMyTasks } from "@/lib/my-tasks"
import { roleLabel, useUser } from "@/lib/user-context"
import { cn } from "@/lib/utils"
import { format12Hour } from "@/lib/time"
import { DayOfWeek, ClassSlot } from "@/types/app"
import {
  BookOpen, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList,
  ListTodo, MapPin, Megaphone, X,
} from "lucide-react"
import { TaskModal } from "@/components/tasks/TaskModal"
import { toast } from "@/lib/toast"
import { KanbanPriority, KanbanProject, KanbanStatus, KanbanTask } from "@/types/kanban"

type Filter = "pending" | "In Progress" | "Completed" | "all"
type SpaceTab = "tasks" | "events" | "calendar"
type EventKind = "class" | "exam" | "announcement" | "event" | "academic"

interface SpaceEvent {
  id: string
  title: string
  subtitle?: string
  kind: EventKind
  date?: string        // YYYY-MM-DD (single day)
  startDate?: string   // range start (academic calendar)
  endDate?: string     // range end
  day?: DayOfWeek      // recurring weekly (class/exam without date)
  startTime?: string
  endTime?: string
  location?: string
  eventId?: string
  allowCheckin?: boolean
  checkinDeadline?: string | null
  myStatus?: string | null
  canCheckin?: boolean
}

const KIND_STYLE: Record<EventKind, { label: string; cls: string; dot: string }> = {
  class:        { label: "Class",        cls: "bg-primary/10 text-primary border-primary/25",             dot: "bg-primary" },
  exam:         { label: "Exam",         cls: "bg-destructive/10 text-destructive border-destructive/25", dot: "bg-destructive" },
  announcement: { label: "Notice",       cls: "bg-warning/10 text-warning border-warning/25",             dot: "bg-warning" },
  event:        { label: "Team Event",   cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25", dot: "bg-emerald-500" },
  academic:     { label: "Academic",     cls: "bg-secondary text-secondary-foreground border-border",     dot: "bg-muted-foreground" },
}

const WEEK_ORDER: DayOfWeek[] = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"]
const WEEK_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
function todayIso(): string { return isoDate(new Date()) }
function dayOfWeekOf(iso: string): DayOfWeek {
  const d = new Date(`${iso}T00:00:00`)
  return (WEEK_SHORT[d.getDay()] as DayOfWeek)
}
function prettyDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
}

// My Space: everything personal in one place — tasks, personalised events and
// a calendar view. Events come from announcements with a date, the member's own
// class routine, published exam routines, team events they are listed on, and
// the academic calendar.
export function MyTasksPage() {
  const user = useUser()
  const [tab, setTab] = useState<SpaceTab>("tasks")

  // ── Tasks ──────────────────────────────────────────────────────────────────
  const { projects, mine, counts: summaryCounts, loading, error, refresh } = useMyTasks()
  const [filter, setFilter] = useState<Filter>("pending")
  const [overrides, setOverrides] = useState<Record<string, KanbanStatus>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)

  const withStatus = mine.map(t => ({ ...t, status: overrides[t.id] ?? t.status }))
  const counts = {
    pending: withStatus.filter(t => t.status !== "Completed").length,
    inProgress: withStatus.filter(t => t.status === "In Progress").length,
    completed: withStatus.filter(t => t.status === "Completed").length,
  }
  const visible = withStatus
    .filter(t => filter === "all" ? true : filter === "pending" ? t.status !== "Completed" : t.status === filter)
    .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) || String(a.due).localeCompare(String(b.due)))

  const changeStatus = async (id: string, status: KanbanStatus) => {
    const previous = overrides[id]
    setOverrides(o => ({ ...o, [id]: status }))
    setSavingId(id); setSaveError(null)
    try {
      await projectsApi.updateTask(id, { status })
      toast.success(`Status changed to ${status}`)
    } catch (e: any) {
      setOverrides(o => { const next = { ...o }; if (previous) next[id] = previous; else delete next[id]; return next })
      const message = e?.message || "Could not update the task status."
      setSaveError(message)
      toast.error(message)
    } finally {
      setSavingId(null)
    }
  }

  const detailRaw = detailId ? withStatus.find(t => t.id === detailId) : null
  const detailTask: KanbanTask | null = detailRaw ? {
    id: detailRaw.id, projectId: detailRaw.projectId, title: detailRaw.title, description: detailRaw.description ?? "",
    createdByName: detailRaw.createdByName ?? "",
    status: detailRaw.status as KanbanStatus, priority: detailRaw.priority as KanbanPriority,
    assignee: detailRaw.assigneeLabel || detailRaw.createdByName || user.name || "Member",
    due: detailRaw.due ?? "", tags: detailRaw.tags ?? [], createdAt: detailRaw.createdAt,
    assigneeId: detailRaw.assigneeId ?? null,
    assigneeIds: Array.isArray(detailRaw.assigneeIds) && detailRaw.assigneeIds.length ? detailRaw.assigneeIds : (detailRaw.assigneeId ? [detailRaw.assigneeId] : []),
    assigneeNames: Array.isArray(detailRaw.assigneeNames) && detailRaw.assigneeNames.length ? detailRaw.assigneeNames : (detailRaw.assigneeLabel ? [detailRaw.assigneeLabel] : []),
    assignedSubteamId: detailRaw.assignedSubteamId ?? null,
    assignedSubteamIds: Array.isArray(detailRaw.assignedSubteamIds) ? detailRaw.assignedSubteamIds : [],
    assignedSubteamNames: Array.isArray(detailRaw.assignedSubteamNames) ? detailRaw.assignedSubteamNames : [],
    subteamId: detailRaw.subteamId ?? null,
    subteamName: detailRaw.subteamName ?? "",
    teamName: detailRaw.teamName ?? "",
    canManage: false,
    canChangeStatus: true,
  } : null
  const detailProjects: KanbanProject[] = projects.map(p => ({ id: p.id, name: p.name, description: p.description ?? "", color: p.color ?? "#6366f1", createdAt: p.createdAt }))

  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: "pending", label: "Pending", count: counts.pending },
    { id: "In Progress", label: "In Progress", count: counts.inProgress },
    { id: "Completed", label: "Completed", count: counts.completed },
    { id: "all", label: "All", count: mine.length },
  ]

  // ── Personalised events ───────────────────────────────────────────────────
  const routineQuery = useCachedQuery("routine:mine", () => routinesApi.getMyRoutine())
  const academicQuery = useCachedQuery("academic:overview", () => academicApi.getOverview())
  const announcementsQuery = useCachedQuery("announcements", () => announcementsApi.list())
  const eventsQuery = useCachedQuery("events", () => eventsApi.list())

  const routine: ClassSlot[] = Array.isArray(routineQuery.data) ? routineQuery.data : []
  const academic = academicQuery.data
  const announcements: any[] = Array.isArray(announcementsQuery.data) ? announcementsQuery.data : []
  const teamEvents: any[] = Array.isArray(eventsQuery.data) ? eventsQuery.data : []

  const spaceEvents = useMemo<SpaceEvent[]>(() => {
    const list: SpaceEvent[] = []

    // Weekly classes from the uploaded routine
    for (const slot of routine) {
      list.push({
        id: `class-${slot.day}-${slot.startTime}-${slot.course}`,
        title: slot.course,
        subtitle: "Class",
        kind: "class",
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
      })
    }

    // Exam routine published by the developer
    for (const exam of academic?.myExams || []) {
      list.push({
        id: `exam-${exam.id}`,
        title: exam.course,
        subtitle: `${exam.examType === "FINAL" ? "Final" : "Midterm"} exam`,
        kind: "exam",
        date: exam.date || undefined,
        day: exam.date ? undefined : exam.day,
        startTime: exam.startTime,
        endTime: exam.endTime,
        location: exam.room,
      })
    }

    // Announcements with a date/time become events; notices stay in the list
    for (const a of announcements) {
      if (!a.date) continue
      list.push({
        id: `ann-${a.id}`,
        title: a.title,
        subtitle: a.message,
        kind: "announcement",
        date: a.date,
        startTime: a.startTime || undefined,
        endTime: a.endTime || undefined,
      })
    }

    // Team events: individual items when the member is on the list, team-wide otherwise
    for (const e of teamEvents) {
      const onList = Array.isArray(e.memberIds) && e.memberIds.includes(user.id)
      const teamWide = !Array.isArray(e.memberIds) || e.memberIds.length === 0
      if (!onList && !teamWide) continue
      for (const d of e.dates || []) {
        list.push({
          id: `event-${e.id}-${d.date}`,
          title: e.name,
          subtitle: e.description || "Team event",
          kind: "event",
          date: d.date,
          startTime: d.startTime,
          endTime: d.endTime,
          location: e.location,
          eventId: e.id,
          allowCheckin: e.allowCheckin,
          checkinDeadline: e.checkinDeadline,
          myStatus: e.myStatus,
          canCheckin: onList,
        })
      }
    }

    // Academic calendar ranges → one entry per day
    for (const ev of academic?.events || []) {
      const start = ev.startDate
      const end = ev.endDate || start
      const startD = new Date(`${start}T00:00:00`)
      const endD = new Date(`${end}T00:00:00`)
      if (Number.isNaN(startD.getTime()) || Number.isNaN(endD.getTime())) continue
      let cursor = startD
      let guard = 0
      while (cursor <= endD && guard < 90) {
        list.push({
          id: `acad-${ev.id}-${isoDate(cursor)}`,
          title: ev.title,
          subtitle: ev.description || ev.category,
          kind: "academic",
          date: isoDate(cursor),
          startTime: ev.startTime || undefined,
          endTime: ev.endTime || undefined,
        })
        cursor = new Date(cursor.getTime() + 86400000)
        guard++
      }
    }

    return list
  }, [routine, academic?.events, academic?.myExams, announcements, teamEvents, user.id])

  // Upcoming list: dated entries from today, plus the next occurrence of
  // weekly classes/exams that have no date.
  const today = todayIso()
  const upcoming = useMemo(() => {
    const dated = spaceEvents
      .filter(e => e.date && e.date >= today)
      .sort((a, b) => (a.date! + (a.startTime || "")).localeCompare(b.date! + (b.startTime || "")))

    const recurring = spaceEvents
      .filter(e => !e.date && e.day)
      .sort((a, b) => WEEK_ORDER.indexOf(a.day!) - WEEK_ORDER.indexOf(b.day!) || (a.startTime || "").localeCompare(b.startTime || ""))

    return { dated, recurring }
  }, [spaceEvents, today])

  const [checkinBusy, setCheckinBusy] = useState<string | null>(null)
  const respondCheckin = async (event: SpaceEvent, status: "GOING" | "DECLINED") => {
    if (!event.eventId) return
    setCheckinBusy(event.id)
    try {
      await eventsApi.checkin(event.eventId, status)
      toast.success(status === "GOING" ? "Checked in — you're going." : "Marked as not going.")
      eventsQuery.refresh()
    } catch (e: any) {
      toast.error(e?.message || "Could not check in.")
    } finally {
      setCheckinBusy(null)
    }
  }

  // ── Calendar view ─────────────────────────────────────────────────────────
  const [monthOffset, setMonthOffset] = useState(0)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const base = new Date()
  const monthDate = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1)
  const monthLabel = monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })

  const calendarCells = useMemo(() => {
    const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
    const startOffset = first.getDay() // Sunday-first grid
    const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate()
    const cells: { iso: string | null; day: number | null }[] = []
    for (let i = 0; i < startOffset; i++) cells.push({ iso: null, day: null })
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = isoDate(new Date(monthDate.getFullYear(), monthDate.getMonth(), d))
      cells.push({ iso, day: d })
    }
    while (cells.length % 7 !== 0) cells.push({ iso: null, day: null })
    return cells
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthOffset])

  const eventsByDate = useMemo(() => {
    const map = new Map<string, SpaceEvent[]>()
    const push = (date: string, ev: SpaceEvent) => {
      if (!map.has(date)) map.set(date, [])
      map.get(date)!.push(ev)
    }
    for (const ev of spaceEvents) {
      if (ev.date) push(ev.date, ev)
      else if (ev.day) {
        // Expand the weekly slot across the visible month
        for (const cell of calendarCells) {
          if (cell.iso && dayOfWeekOf(cell.iso) === ev.day) push(cell.iso, ev)
        }
      }
    }
    for (const [, list] of map) list.sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""))
    return map
  }, [spaceEvents, calendarCells])

  const selectedEvents = selectedDay ? eventsByDate.get(selectedDay) || [] : []

  const eventCount = upcoming.dated.length

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">My Space</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {user.name} · {roleLabel(user.role)}{user.team ? ` · ${user.team}` : ""}{user.subteam ? ` · ${user.subteam}` : ""}
          </p>
          <p className="text-muted-foreground text-sm mt-0.5">Your tasks, personalised events and calendar in one place.</p>
        </div>
        <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border self-start">
          {([
            { id: "tasks" as SpaceTab, label: "Tasks", count: counts.pending, Icon: ClipboardList },
            { id: "events" as SpaceTab, label: "Events", count: eventCount, Icon: CalendarDays },
            { id: "calendar" as SpaceTab, label: "Calendar", count: 0, Icon: CalendarDays },
          ]).map(({ id, label, count, Icon }) => (
            <Button key={id} size="sm" variant={tab === id ? "default" : "ghost"} className="h-7 text-xs px-3 gap-1.5" onClick={() => setTab(id)}>
              <Icon size={12} /> {label}{count > 0 && <span className="font-mono opacity-70">{count}</span>}
            </Button>
          ))}
        </div>
      </div>

      {tab === "tasks" && (
        <>
          {(() => {
            // Events where this member is on the list behave like individual
            // task items in My Space (with their own check-in).
            const myEventTasks = teamEvents.filter(e => Array.isArray(e.memberIds) && e.memberIds.includes(user.id))
            if (myEventTasks.length === 0) return null
            return (
              <Card className="border-emerald-500/25">
                <CardContent className="p-4 space-y-2">
                  <p className="text-sm font-bold text-foreground flex items-center gap-1.5">
                    <CalendarDays size={14} className="text-emerald-500" /> Event tasks
                    <Badge variant="secondary" className="text-[10px] font-mono">{myEventTasks.length}</Badge>
                  </p>
                  {myEventTasks.map(e => {
                    const nextDate = (e.dates || []).map((d: any) => String(d.date)).filter((d: string) => d >= today).sort()[0]
                    const deadlinePassed = e.checkinDeadline ? new Date(e.checkinDeadline).getTime() < Date.now() : false
                    return (
                      <div key={e.id} className="rounded-lg border border-border bg-card/60 px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{e.name}</p>
                          <p className="text-[10px] text-muted-foreground font-mono">
                            {nextDate || "Date TBA"} · {e.location}
                            {e.checkinDeadline ? ` · check-in by ${String(e.checkinDeadline).slice(0, 10)}` : ""}
                          </p>
                        </div>
                        {e.allowCheckin && !deadlinePassed ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <Button size="sm" variant={e.myStatus === "GOING" ? "default" : "outline"} className="h-6 px-2 text-[10px] gap-0.5"
                              onClick={() => respondCheckin({ id: `event-${e.id}`, title: e.name, kind: "event", eventId: e.id }, "GOING")}>
                              <Check size={9} /> Going
                            </Button>
                            <Button size="sm" variant={e.myStatus === "DECLINED" ? "destructive" : "outline"} className="h-6 px-2 text-[10px] gap-0.5"
                              onClick={() => respondCheckin({ id: `event-${e.id}`, title: e.name, kind: "event", eventId: e.id }, "DECLINED")}>
                              <X size={9} /> No
                            </Button>
                          </div>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">{deadlinePassed ? "Check-in closed" : (e.myStatus || "No check-in")}</Badge>
                        )}
                      </div>
                    )
                  })}
                </CardContent>
              </Card>
            )
          })()}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Pending", value: summaryCounts.pending },
              { label: "In Progress", value: summaryCounts.inProgress },
              { label: "Completed", value: summaryCounts.completed },
              { label: "Total", value: summaryCounts.total },
            ].map(s => (
              <Card key={s.label}>
                <CardContent className="p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{s.label}</p>
                  <p className="text-2xl font-black font-mono text-foreground mt-0.5">{s.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border">
              {tabs.map(t => (
                <Button key={t.id} size="sm" variant={filter === t.id ? "default" : "ghost"} className="h-7 text-xs px-3 gap-1.5" onClick={() => setFilter(t.id)}>
                  {t.label} <span className="font-mono opacity-70">{t.count}</span>
                </Button>
              ))}
            </div>
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => refresh()}>Refresh</Button>
          </div>

          {saveError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">{saveError}</div>
          )}
          {error && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">Could not load your tasks.</div>
          )}

          {loading && mine.length === 0 ? (
            <Card><CardContent className="py-16 text-center text-sm text-muted-foreground animate-pulse">Loading your tasks...</CardContent></Card>
          ) : visible.length === 0 ? (
            <Card>
              <CardContent className="py-16 text-center">
                <ListTodo size={32} className="mx-auto mb-3 text-muted-foreground/30" />
                <p className="text-sm font-medium text-foreground">Nothing here</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {filter === "pending" ? "You have no pending tasks. Nice work." : "No tasks match this filter."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {visible.map(t => {
                const proj = projects.find(p => p.id === t.projectId)
                const prio = PRIORITY_STYLES[t.priority as keyof typeof PRIORITY_STYLES]
                const col = KANBAN_COLUMNS.find(c => c.id === t.status)
                return (
                  <Card key={t.id} className="overflow-hidden cursor-pointer transition-colors hover:border-primary/40" onClick={() => setDetailId(t.id)}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: proj?.color || "#6366f1" }} />
                            <p className="text-sm font-semibold text-foreground truncate">{t.title}</p>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {proj?.name || "Project"}{t.subteamName ? ` · ${t.subteamName}` : ""}{t.due ? ` · Due ${formatDue(t.due)}` : ""}
                          </p>
                        </div>
                        {prio && <span className={cn("text-[11px] font-semibold shrink-0", prio.text)}>{prio.label}</span>}
                      </div>
                      {t.description && <p className="text-xs text-muted-foreground line-clamp-2">{t.description}</p>}
                      {t.tags?.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {t.tags.map((tag: string) => <Badge key={tag} variant="secondary" className="text-[10px]">{tag}</Badge>)}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/50">
                        <span className="text-[11px] text-muted-foreground">Assigned by {t.createdByName || "a manager"}</span>
                        <div onClick={e => e.stopPropagation()}>
                        <Select value={t.status} onValueChange={v => changeStatus(t.id, v as KanbanStatus)} disabled={savingId === t.id}>
                          <SelectTrigger className={cn("h-8 w-40 text-xs border", col?.border, col?.bg)}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {KANBAN_COLUMNS.map(c => <SelectItem key={c.id} value={c.id}><span className={c.color}>{c.label}</span></SelectItem>)}
                          </SelectContent>
                        </Select>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </>
      )}

      {tab === "events" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <Card>
            <CardContent className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-foreground flex items-center gap-1.5"><CalendarDays size={14} className="text-primary" /> Upcoming</p>
                <Badge variant="secondary" className="text-[10px] font-mono">{upcoming.dated.length}</Badge>
              </div>
              {upcoming.dated.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">No upcoming events yet.</p>
              ) : upcoming.dated.slice(0, 40).map(ev => <EventRow key={ev.id} ev={ev} onCheckin={respondCheckin} busy={checkinBusy === ev.id} />)}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardContent className="p-4 space-y-2.5">
                <p className="text-sm font-bold text-foreground flex items-center gap-1.5"><BookOpen size={14} className="text-primary" /> Weekly routine</p>
                {upcoming.recurring.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">Upload your class routine to see it here.</p>
                ) : upcoming.recurring.map(ev => <EventRow key={ev.id} ev={ev} />)}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 space-y-2.5">
                <p className="text-sm font-bold text-foreground flex items-center gap-1.5"><Megaphone size={14} className="text-warning" /> Notices</p>
                {announcements.filter(a => !a.date).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No notices right now.</p>
                ) : announcements.filter(a => !a.date).slice(0, 8).map(a => (
                  <div key={a.id} className="rounded-lg border border-border bg-card/60 px-3 py-2">
                    <p className="text-xs font-semibold text-foreground">{a.title}</p>
                    <p className="text-[11px] text-muted-foreground">{a.message}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === "calendar" && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => { setMonthOffset(o => o - 1); setSelectedDay(null) }} aria-label="Previous month"><ChevronLeft size={14} /></Button>
                <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => { setMonthOffset(o => o + 1); setSelectedDay(null) }} aria-label="Next month"><ChevronRight size={14} /></Button>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setMonthOffset(0); setSelectedDay(today) }}>Today</Button>
              </div>
              <p className="text-sm font-bold text-foreground">{monthLabel}</p>
              <div className="hidden sm:flex items-center gap-2 text-[10px] text-muted-foreground flex-wrap">
                {(Object.keys(KIND_STYLE) as EventKind[]).map(k => (
                  <span key={k} className="flex items-center gap-1"><span className={cn("w-2 h-2 rounded-full", KIND_STYLE[k].dot)} />{KIND_STYLE[k].label}</span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEK_SHORT.map(d => <div key={d} className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground py-1">{d}</div>)}
              {calendarCells.map((cell, i) => {
                if (!cell.iso) return <div key={`empty-${i}`} className="min-h-20 rounded-lg bg-muted/20" />
                const evs = eventsByDate.get(cell.iso) || []
                const isToday = cell.iso === today
                const selected = cell.iso === selectedDay
                return (
                  <button
                    key={cell.iso}
                    onClick={() => setSelectedDay(selected ? null : cell.iso)}
                    className={cn(
                      "min-h-20 rounded-lg border p-1.5 text-left transition-colors flex flex-col gap-1",
                      selected ? "border-primary bg-primary/5 ring-1 ring-primary/30" : isToday ? "border-primary/40 bg-primary/5" : "border-border bg-card hover:border-primary/30"
                    )}
                  >
                    <span className={cn("text-[11px] font-mono font-bold", isToday ? "text-primary" : "text-foreground")}>{cell.day}</span>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      {evs.slice(0, 3).map((ev, idx) => (
                        <span key={`${ev.id}-${idx}`} className={cn("truncate rounded px-1 py-0.5 text-[9px] font-medium border", KIND_STYLE[ev.kind].cls)}>
                          {ev.startTime ? `${ev.startTime} ` : ""}{ev.title}
                        </span>
                      ))}
                      {evs.length > 3 && <span className="text-[9px] text-muted-foreground">+{evs.length - 3} more</span>}
                    </div>
                  </button>
                )
              })}
            </div>

            {selectedDay && (
              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                <p className="text-xs font-bold text-foreground">{prettyDate(selectedDay)} · {selectedEvents.length} item{selectedEvents.length === 1 ? "" : "s"}</p>
                {selectedEvents.length === 0
                  ? <p className="text-[11px] text-muted-foreground">Nothing scheduled.</p>
                  : selectedEvents.map(ev => <EventRow key={ev.id} ev={ev} onCheckin={respondCheckin} busy={checkinBusy === ev.id} />)}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <TaskModal
        open={!!detailTask}
        task={detailTask}
        projects={detailProjects}
        defaultProjectId={detailTask?.projectId ?? ""}
        currentUserId={user.id}
        currentUserName={user.name || "Member"}
        currentUserRole={user.role}
        canEdit={false}
        canNote={true}
        canStatus={true}
        canAssign={false}
        canDelete={false}
        assignOptions={{ members: [], subteams: [] }}
        onSave={(t) => {
          const current = withStatus.find(x => x.id === t.id)
          if (!current) { setDetailId(null); return }
          const statusChanged = current.status !== t.status
          const descriptionChanged = (current.description ?? "") !== (t.description ?? "")
          const tagsChanged = JSON.stringify(current.tags ?? []) !== JSON.stringify(t.tags ?? [])
          if (statusChanged) changeStatus(t.id, t.status)
          if (descriptionChanged || tagsChanged) {
            projectsApi.updateTask(t.id, { description: t.description, tags: t.tags })
              .then(() => refresh())
              .catch(() => {})
          }
          setDetailId(null)
        }}
        onDelete={() => {}}
        onClose={() => setDetailId(null)}
      />
    </div>
  )
}

function EventRow({ ev, onCheckin, busy }: {
  ev: SpaceEvent
  onCheckin?: (ev: SpaceEvent, status: "GOING" | "DECLINED") => void
  busy?: boolean
}) {
  const style = KIND_STYLE[ev.kind]
  const deadlinePassed = ev.checkinDeadline ? new Date(ev.checkinDeadline).getTime() < Date.now() : false
  return (
    <div className="rounded-lg border border-border bg-card/60 px-3 py-2 space-y-1">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={cn("text-[9px] font-bold uppercase tracking-wide rounded border px-1.5 py-0.5", style.cls)}>{style.label}</span>
            <p className="text-xs font-semibold text-foreground truncate">{ev.title}</p>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{ev.subtitle}</p>
          <p className="text-[10px] font-mono text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
            {ev.date && <span>{prettyDate(ev.date)}</span>}
            {!ev.date && ev.day && <span>Every {ev.day}</span>}
            {(ev.startTime || ev.endTime) && <span>{ev.startTime ? format12Hour(ev.startTime) : ""}{ev.endTime ? ` – ${format12Hour(ev.endTime)}` : ""}</span>}
            {ev.location && <span className="flex items-center gap-0.5"><MapPin size={9} />{ev.location}</span>}
          </p>
        </div>
        {ev.kind === "event" && ev.canCheckin && ev.allowCheckin && onCheckin && (
          <div className="flex items-center gap-1 shrink-0">
            {deadlinePassed ? (
              <Badge variant="secondary" className="text-[9px]">{ev.myStatus === "DECLINED" ? "Not going" : ev.myStatus === "GOING" ? "Going" : "Closed"}</Badge>
            ) : (
              <>
                <Button size="sm" variant={ev.myStatus === "GOING" ? "default" : "outline"} className="h-6 px-2 text-[10px] gap-0.5" disabled={busy} onClick={() => onCheckin(ev, "GOING")}>
                  <Check size={9} /> Going
                </Button>
                <Button size="sm" variant={ev.myStatus === "DECLINED" ? "destructive" : "outline"} className="h-6 px-2 text-[10px] gap-0.5" disabled={busy} onClick={() => onCheckin(ev, "DECLINED")}>
                  <X size={9} /> No
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
