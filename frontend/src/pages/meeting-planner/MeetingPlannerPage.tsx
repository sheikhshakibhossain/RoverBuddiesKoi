import { useState, useMemo } from "react"
import { isFreeDuringInterval } from "@/lib/availability"
import { DAYS } from "@/lib/constants"
import { format12Hour, timeToMinutes } from "@/lib/time"
import { DayOfWeek, Member } from "@/types/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { meetingsApi, membersApi, skillsApi, teamsApi, announcementsApi, eventsApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { canManageScheduler, canScheduleMeetings, subteamScope, teamScope, useUser } from "@/lib/user-context"
import { cn } from "@/lib/utils"
import { AnnouncementDialog } from "@/components/scheduler/AnnouncementDialog"
import { EventDialog } from "@/components/scheduler/EventDialog"
import { AlertCircle, AlertTriangle, ArrowUpRight, BarChart3, Calendar, CalendarPlus, Check, CheckCircle2, Clock, Layers, Loader2, Megaphone, MapPin, RefreshCw, Sparkles, Trash2, TrendingUp, Upload, Users, XCircle, Zap } from "lucide-react"

export interface SlotRecommendation {
  day: DayOfWeek
  startTime: string
  endTime: string
  freeMembers: Member[]
  conflictingMembers: { member: Member; conflictCourse?: string }[]
  missingRoutineMembers: Member[]
  score: number
  consecutiveFreeBlocks: number
  peakHour: boolean
}

export function computeSlotScore(
  freeCount: number,
  missingCount: number,
  conflictCount: number,
  consecutiveFreeBlocks: number,
  peakHour: boolean,
  totalCandidates: number
): number {
  if (totalCandidates === 0) return 0
  const availRatio      = freeCount / totalCandidates
  const missingPenalty  = (missingCount / totalCandidates) * 0.12
  const consecutiveBonus= Math.min(consecutiveFreeBlocks * 0.03, 0.10)
  const peakBonus       = peakHour ? 0.05 : 0
  const raw             = availRatio - missingPenalty + consecutiveBonus + peakBonus
  return Math.round(Math.min(1, Math.max(0, raw)) * 100)
}

export function MeetingPlannerPage() {
  const user    = useUser()
  const tScope  = teamScope(user)
  const stScope = subteamScope(user)

  const [title,           setTitle]           = useState("Team Sync & Project Alignment")
  const [duration,        setDuration]        = useState("60")
  const [team,            setTeam]            = useState<string>(tScope  || "all")
  const [subteam,         setSubteam]         = useState<string>(stScope || "all")
  const [skill,           setSkill]           = useState<string>("all")
  const [targetDay,       setTargetDay]       = useState<string>("all")
  const [windowFilter,    setWindowFilter]    = useState<"all"|"morning"|"afternoon"|"evening">("all")
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0)
  const [scheduleOpen,    setScheduleOpen]    = useState(false)
  const [copied,          setCopied]          = useState(false)
  const [syncStatus,      setSyncStatus]      = useState<string|null>(null)
  const [viewMode,        setViewMode]        = useState<"cards"|"heatmap">("heatmap")
  const [announcementOpen, setAnnouncementOpen] = useState(false)
  const [eventOpen,        setEventOpen]        = useState(false)
  const [editingAnnouncement, setEditingAnnouncement] = useState<any | null>(null)
  const [editingEvent,        setEditingEvent]        = useState<any | null>(null)

  const canManage = canManageScheduler(user.role)
  const announcementsQuery = useCachedQuery("announcements", () => announcementsApi.list())
  const eventsQuery = useCachedQuery("events", () => eventsApi.list())
  const announcements: any[] = Array.isArray(announcementsQuery.data) ? announcementsQuery.data : []
  const teamEvents: any[] = Array.isArray(eventsQuery.data) ? eventsQuery.data : []

  const removeAnnouncement = async (id: string) => {
    try {
      await announcementsApi.remove(id)
      announcementsQuery.refresh()
    } catch (err: any) { setScheduleError(err?.message || "Could not delete the announcement.") }
  }
  const removeEvent = async (id: string) => {
    try {
      await eventsApi.remove(id)
      eventsQuery.refresh()
    } catch (err: any) { setScheduleError(err?.message || "Could not delete the event.") }
  }

  const membersQuery = useCachedQuery("members:{}", () => membersApi.getMembers())
  const teamsQuery = useCachedQuery("teams", () => teamsApi.getTeams())
  const skillsQuery = useCachedQuery("skills:catalog", () => skillsApi.getSkillsCatalog())
  const membersList: Member[] = Array.isArray(membersQuery.data) ? membersQuery.data : []
  const teamsList: { id: string; name: string; subteams: { id: string; name: string }[] }[] = Array.isArray(teamsQuery.data) ? teamsQuery.data : []
  const skillsList: string[] = (skillsQuery.data?.catalog || []).map((s: any) => s.name)
  const loading = membersQuery.loading
  const [scheduling,  setScheduling]  = useState(false)
  const [scheduleError, setScheduleError] = useState<string|null>(null)

  const availableSubteams = team === "all"
    ? [...new Set(teamsList.flatMap(t => (t.subteams || []).map(s => s.name)))]
    : (teamsList.find(t => t.name === team)?.subteams || []).map(s => s.name)

  const candidatePool = membersList.filter(m => {
    if (team    !== "all" && m.team !== team) return false
    if (subteam !== "all" && !(m.subteams || []).includes(subteam)) return false
    if (skill   !== "all" && !(m.skills   || []).some(s => s.toLowerCase() === skill.toLowerCase())) return false
    return true
  })

  const DAYS: DayOfWeek[] = ["Sat","Sun","Mon","Tue","Wed","Thu","Fri"]
  const ALL_STARTS: string[] = []
  for (let h = 8; h <= 19; h++) {
    ALL_STARTS.push(`${h.toString().padStart(2,"0")}:00`)
    if (h < 19) ALL_STARTS.push(`${h.toString().padStart(2,"0")}:30`)
  }

  const filteredStartTimes = ALL_STARTS.filter(t => {
    const m = timeToMinutes(t)
    if (windowFilter === "morning")   return m >= 8*60  && m < 12*60
    if (windowFilter === "afternoon") return m >= 12*60 && m < 16*60
    if (windowFilter === "evening")   return m >= 16*60 && m <= 19*60
    return true
  })

  const candidateDays: DayOfWeek[] = targetDay !== "all" ? [targetDay as DayOfWeek] : DAYS
  const durationMins = parseInt(duration, 10) || 60

  // Pre-compute per-member per-day 30-min bucket availability (memoised on pool identity)
  const poolKey = candidatePool.map(m => m.id).join(",")
  const memberAvailCache = useMemo(() => {
    const cache: Record<string, boolean[][]> = {}
    for (const m of candidatePool) {
      if (!m.schedule || m.schedule.length === 0) {
        cache[m.id] = DAYS.map(() => ALL_STARTS.map(() => false))
        continue
      }
      cache[m.id] = DAYS.map(day =>
        ALL_STARTS.map(st => {
          const endMins = timeToMinutes(st) + 30
          const endH    = Math.floor(endMins/60), endM = endMins%60
          const endStr  = `${endH.toString().padStart(2,"0")}:${endM.toString().padStart(2,"0")}`
          return isFreeDuringInterval(m.schedule, day, st, endStr).isFree
        })
      )
    }
    return cache
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolKey])

  const evaluatedSlots: SlotRecommendation[] = useMemo(() => {
    const slots: SlotRecommendation[] = []
    for (const day of candidateDays) {
      const dayIdx = DAYS.indexOf(day)
      for (const st of filteredStartTimes) {
        const startMins = timeToMinutes(st)
        const endMins   = startMins + durationMins
        if (endMins > 20 * 60) continue
        const endH = Math.floor(endMins/60), endM = endMins%60
        const endStr = `${endH.toString().padStart(2,"0")}:${endM.toString().padStart(2,"0")}`

        const freeMembers:            Member[]                                       = []
        const conflictingMembers:     { member: Member; conflictCourse?: string }[]  = []
        const missingRoutineMembers:  Member[]                                       = []

        for (const m of candidatePool) {
          if (!m.schedule || m.schedule.length === 0) { missingRoutineMembers.push(m); continue }
          const check = isFreeDuringInterval(m.schedule, day, st, endStr)
          if (check.isFree) freeMembers.push(m)
          else              conflictingMembers.push({ member: m, conflictCourse: check.conflictCourse })
        }

        // Count adjacent 30-min windows where all routined members are also free
        let consecutiveFreeBlocks = 0
        const bi0 = ALL_STARTS.indexOf(st)
        const routinedPool = candidatePool.filter(m => m.schedule && m.schedule.length > 0)
        for (let delta = -2; delta <= 2; delta++) {
          if (delta === 0) continue
          const bi = bi0 + delta
          if (bi < 0 || bi >= ALL_STARTS.length) continue
          if (routinedPool.every(m => memberAvailCache[m.id]?.[dayIdx]?.[bi] === true))
            consecutiveFreeBlocks++
        }

        const peakHour = (startMins >= 16*60 && startMins <= 19*60) || (startMins >= 8*60 && startMins < 10*60)
        const score    = computeSlotScore(freeMembers.length, missingRoutineMembers.length, conflictingMembers.length, consecutiveFreeBlocks, peakHour, candidatePool.length)

        slots.push({ day, startTime: st, endTime: endStr, freeMembers, conflictingMembers, missingRoutineMembers, score, consecutiveFreeBlocks, peakHour })
      }
    }
    slots.sort((a, b) => b.score - a.score || b.freeMembers.length - a.freeMembers.length || (b.peakHour ? 1 : -1))
    return slots
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberAvailCache, candidateDays.join(","), filteredStartTimes.join(","), durationMins])

  const topSlots    = evaluatedSlots.slice(0, 6)
  const currentSlot = topSlots[selectedSlotIdx] ?? topSlots[0]

  // Weekly heatmap: pct of members free per day × 2-hr window
  const heatmapData = useMemo(() => {
    const windows = [
      { label: "8–10 AM",  range: [8*60,  10*60] },
      { label: "10–12 PM", range: [10*60, 12*60] },
      { label: "12–2 PM",  range: [12*60, 14*60] },
      { label: "2–4 PM",   range: [14*60, 16*60] },
      { label: "4–6 PM",   range: [16*60, 18*60] },
      { label: "6–8 PM",   range: [18*60, 20*60] },
    ]
    const routinedPool = candidatePool.filter(m => m.schedule && m.schedule.length > 0)
    return DAYS.map(day => {
      const dayIdx = DAYS.indexOf(day)
      return {
        day,
        windows: windows.map(w => {
          const buckets = ALL_STARTS.filter(t => { const m = timeToMinutes(t); return m >= w.range[0] && m < w.range[1] })
          if (!buckets.length || !routinedPool.length) return { label: w.label, pct: 0 }
          let free = 0
          for (const m of routinedPool) for (const st of buckets) {
            const bi = ALL_STARTS.indexOf(st)
            if (memberAvailCache[m.id]?.[dayIdx]?.[bi]) free++
          }
          return { label: w.label, pct: Math.round((free / (routinedPool.length * buckets.length)) * 100) }
        })
      }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberAvailCache, poolKey])

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const resetFilters = () => { setTeam("all"); setSubteam("all"); setSkill("all"); setTargetDay("all"); setWindowFilter("all"); setSelectedSlotIdx(0) }

  const scoreColor = (s: number) =>
    s >= 80 ? "text-emerald-500" : s >= 60 ? "text-amber-500" : s >= 40 ? "text-orange-500" : "text-rose-500"
  const scoreBg = (s: number) =>
    s >= 80 ? "bg-emerald-500/10 border-emerald-500/30" : s >= 60 ? "bg-amber-400/10 border-amber-400/30" : s >= 40 ? "bg-orange-500/10 border-orange-500/30" : "bg-rose-500/10 border-rose-500/30"
  const scoreBar = (s: number) =>
    s >= 80 ? "bg-emerald-500" : s >= 60 ? "bg-amber-400" : s >= 40 ? "bg-orange-400" : "bg-rose-500"
  const heatColor = (pct: number) => {
    if (pct >= 80) return "bg-emerald-500    text-white"
    if (pct >= 60) return "bg-emerald-400/80 text-white"
    if (pct >= 40) return "bg-amber-400/80   text-foreground"
    if (pct >= 20) return "bg-orange-400/70  text-foreground"
    if (pct  >  0) return "bg-rose-400/60    text-foreground"
    return "bg-muted/50 text-muted-foreground"
  }

  const scheduleMeeting = async () => {
    if (!currentSlot) return
    const teamObj = teamsList.find(t => t.name === team)
    if (!teamObj) { setScheduleError("Select a specific team before scheduling."); return }
    const subteamObj = subteam !== "all" ? teamObj.subteams.find(s => s.name === subteam) : undefined
    setScheduling(true); setScheduleError(null)
    try {
      await meetingsApi.createMeeting({
        title,
        teamId: teamObj.id,
        subteamId: subteamObj?.id ?? null,
        day: currentSlot.day,
        startTime: currentSlot.startTime,
        endTime: currentSlot.endTime,
        attendeeCount: currentSlot.freeMembers.length,
      })
      setSyncStatus("Meeting scheduled. It now shows on the dashboard for attendees.")
      setTimeout(() => setSyncStatus(null), 4000)
    } catch (err: any) {
      setScheduleError(err?.message || "Could not schedule the meeting.")
    } finally {
      setScheduling(false)
    }
  }

  const downloadIcsFile = () => {
    if (!currentSlot) return
    const now = new Date()
    const ics = `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//RoverBuddies//AI-Scheduler//EN\nCALSCALE:GREGORIAN\nMETHOD:REQUEST\nBEGIN:VEVENT\nUID:rb-${Date.now()}@roverbuddies.local\nDTSTAMP:${now.toISOString().replace(/[-:]/g,"").split(".")[0]}Z\nSUMMARY:${title} – CAIR Lab\nDESCRIPTION:AI Scheduled Meeting\\nScope: ${team !== "all" ? team : "All Teams"}\\nAttendees (${currentSlot.freeMembers.length}): ${currentSlot.freeMembers.map(m => m.name).join(", ")}\nLOCATION:CAIR Lab / Rover Lab\\, UIU\nSTATUS:CONFIRMED\nEND:VEVENT\nEND:VCALENDAR`
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" })
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob)
    a.setAttribute("download", `RoverBuddies_${currentSlot.day}_Meeting.ics`)
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setSyncStatus("iCalendar (.ics) file downloaded!"); setTimeout(() => setSyncStatus(null), 3000)
  }

  const copyInviteText = () => {
    if (!currentSlot) return
    navigator.clipboard.writeText(
      `📅 *RoverBuddies Meeting*\n📌 *Topic:* ${title}\n🕒 *When:* ${currentSlot.day} · ${format12Hour(currentSlot.startTime)}–${format12Hour(currentSlot.endTime)} (BST)\n👥 *Scope:* ${team !== "all" ? team : "All Teams"}${subteam !== "all" ? ` · ${subteam}` : ""}\n📊 *AI Score:* ${currentSlot.score}%\n✅ *Free (${currentSlot.freeMembers.length}):*\n${currentSlot.freeMembers.map(m => `• ${m.name}`).join("\n")}${currentSlot.conflictingMembers.length > 0 ? `\n⚠️ *In Class:* ${currentSlot.conflictingMembers.map(c => c.member.name).join(", ")}` : ""}`
    )
    setCopied(true); setTimeout(() => setCopied(false), 2500)
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* Page Header */}
      <div className="relative rounded-2xl overflow-hidden border border-border bg-gradient-to-br from-primary/8 via-card to-card p-5 sm:p-6">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_hsl(var(--primary)/0.08),transparent_60%)] pointer-events-none" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <div className="w-7 h-7 rounded-lg bg-primary/15 flex items-center justify-center">
                <Sparkles size={14} className="text-primary" />
              </div>
              <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">AI-Powered · Dhaka BST UTC+6</Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">Scheduler</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Heatmap &amp; optimal slot recommendations across <strong>{candidatePool.length}</strong> CAIR Lab members' live routines
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {canManage && (
              <>
                <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => { setEditingAnnouncement(null); setAnnouncementOpen(true) }}>
                  <Megaphone size={12} /> Set Announcement
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => { setEditingEvent(null); setEventOpen(true) }}>
                  <CalendarPlus size={12} /> Add Event
                </Button>
              </>
            )}
            <div className="flex items-center gap-0.5 p-1 rounded-xl bg-muted/60 border border-border">
              {(["cards","heatmap"] as const).map(m => (
                <button key={m} onClick={() => setViewMode(m)}
                  className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all capitalize",
                    viewMode === m ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {m === "cards" ? <><Layers size={11}/> Cards</> : <><BarChart3 size={11}/> Heatmap</>}
                </button>
              ))}
            </div>
            <Button variant="ghost" size="sm" className="gap-1.5 text-xs text-muted-foreground" onClick={resetFilters}>
              <RefreshCw size={11}/> Reset
            </Button>
          </div>
        </div>
      </div>

      {/* Announcements & events posted from the Scheduler (managers only can post) */}
      {(announcements.length > 0 || teamEvents.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <Card className="shadow-xs">
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5"><Megaphone size={13} className="text-primary" /> Announcements <Badge variant="secondary" className="text-[10px] font-mono">{announcements.length}</Badge></CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2 max-h-56 overflow-y-auto">
              {announcements.length === 0 ? (
                <p className="text-xs text-muted-foreground">No announcements posted yet.</p>
              ) : announcements.slice(0, 6).map(a => (
                <div key={a.id} className="rounded-lg border border-border bg-card/60 px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{a.title}</p>
                      <p className="text-[11px] text-muted-foreground line-clamp-2">{a.message}</p>
                      {(a.date || a.startTime) && (
                        <p className="text-[10px] font-mono text-muted-foreground mt-0.5">{[a.date, a.startTime, a.endTime].filter(Boolean).join(" · ")}</p>
                      )}
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted" onClick={() => { setEditingAnnouncement(a); setAnnouncementOpen(true) }} aria-label="Edit announcement"><Calendar size={11} /></button>
                        <button className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={() => removeAnnouncement(a.id)} aria-label="Delete announcement"><Trash2 size={11} /></button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="shadow-xs">
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5"><CalendarPlus size={13} className="text-emerald-500" /> Team Events <Badge variant="secondary" className="text-[10px] font-mono">{teamEvents.length}</Badge></CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2 max-h-56 overflow-y-auto">
              {teamEvents.length === 0 ? (
                <p className="text-xs text-muted-foreground">No events yet. Use “Add Event” to create one.</p>
              ) : teamEvents.slice(0, 6).map(e => (
                <div key={e.id} className="rounded-lg border border-border bg-card/60 px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{e.name}</p>
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1"><MapPin size={9} />{e.location}</p>
                      <p className="text-[10px] font-mono text-muted-foreground mt-0.5">{(e.dates || []).map((d: any) => d.date).join(", ")}</p>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted" onClick={() => { setEditingEvent(e); setEventOpen(true) }} aria-label="Edit event"><Calendar size={11} /></button>
                        <button className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={() => removeEvent(e.id)} aria-label="Delete event"><Trash2 size={11} /></button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">

        {/* ── Config Panel ── */}
        <div className="col-span-1 space-y-3">
          <Card className="border-border shadow-xs">
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5"><Zap size={13} className="text-primary"/> Config</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-3">

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Meeting Title</label>
                <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Rover Sprint Review" className="text-sm h-8"/>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Team</label>
                  <Select value={team} disabled={tScope !== null} onValueChange={v => { setTeam(v); setSubteam("all"); setSelectedSlotIdx(0) }}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue/></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Teams</SelectItem>
                      {teamsList.map(t => <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Subteam</label>
                  <Select value={subteam} disabled={stScope !== null} onValueChange={v => { setSubteam(v); setSelectedSlotIdx(0) }}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue/></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      {availableSubteams.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Duration</label>
                  <Select value={duration} onValueChange={v => { setDuration(v); setSelectedSlotIdx(0) }}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue/></SelectTrigger>
                    <SelectContent>
                      {[["15","15 min"],["30","30 min"],["45","45 min"],["60","1 hr"],["90","1.5 hr"],["120","2 hr"]].map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Day</label>
                  <Select value={targetDay} onValueChange={v => { setTargetDay(v); setSelectedSlotIdx(0) }}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue/></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any Day</SelectItem>
                      {DAYS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Time Window</label>
                <div className="grid grid-cols-2 gap-1">
                  {(["all","morning","afternoon","evening"] as const).map(w => (
                    <button key={w} onClick={() => { setWindowFilter(w); setSelectedSlotIdx(0) }}
                      className={cn("rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-all capitalize",
                        windowFilter === w ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:border-primary/40 hover:text-foreground")}>
                      {w === "all" ? "All Day" : w}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Skill Required</label>
                <Select value={skill} onValueChange={v => { setSkill(v); setSelectedSlotIdx(0) }}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Any Skill"/></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any Skill</SelectItem>
                    {skillsList.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Audience chip */}
          <div className="rounded-xl border border-border bg-card p-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Users size={14} className="text-primary"/>
            </div>
            <div>
              <p className="text-lg font-black text-foreground leading-none">{candidatePool.length}</p>
              <p className="text-[11px] text-muted-foreground">members in scope</p>
            </div>
          </div>

          {candidatePool.filter(m => !m.schedule || !m.schedule.length).length > 0 && (
            <div className="rounded-xl border border-warning/30 bg-warning/5 p-3 flex gap-2 text-xs text-muted-foreground">
              <AlertTriangle size={12} className="text-warning shrink-0 mt-0.5"/>
              <span><strong className="text-foreground">{candidatePool.filter(m => !m.schedule || !m.schedule.length).length}</strong> members have no routine — marked as uncertain</span>
            </div>
          )}
        </div>

        {/* ── Results Panel ── */}
        <div className="col-span-1 lg:col-span-3 space-y-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-28 gap-4">
              <div className="relative">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
                  <Sparkles size={26} className="text-primary animate-pulse"/>
                </div>
                <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary animate-ping opacity-60"/>
              </div>
              <div className="text-center">
                <p className="text-sm font-bold text-foreground">AI computing optimal windows…</p>
                <p className="text-xs text-muted-foreground mt-1">Analysing {membersList.length} members across {DAYS.length * ALL_STARTS.length} time slots</p>
              </div>
            </div>

          ) : candidatePool.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
              <Users size={42} className="text-muted-foreground/25"/>
              <p className="text-sm font-bold text-foreground">No members match current filters</p>
              <p className="text-xs text-muted-foreground">Try resetting the team, subteam, or skill criteria</p>
              <Button size="sm" variant="outline" className="mt-1 gap-1.5" onClick={resetFilters}><RefreshCw size={12}/> Reset Filters</Button>
            </div>

          ) : viewMode === "heatmap" ? (
            <Card className="border-border shadow-xs overflow-hidden">
              <CardHeader className="pb-3 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2"><BarChart3 size={13} className="text-primary"/> Weekly Availability Heatmap</CardTitle>
                <CardDescription className="text-xs">Percentage of members free across each day × 2-hour window. Click a cell to see details.</CardDescription>
                {topSlots[0] && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-primary/5 px-2.5 py-1.5 text-[11px]">
                    <Sparkles size={11} className="text-primary" />
                    <span className="font-semibold text-foreground">Recommended window:</span>
                    <span className="font-mono text-foreground">{topSlots[0].day} · {format12Hour(topSlots[0].startTime)}–{format12Hour(topSlots[0].endTime)}</span>
                    <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">{topSlots[0].score}% score</Badge>
                    <span className="text-muted-foreground">{topSlots[0].freeMembers.length}/{candidatePool.length} free</span>
                  </div>
                )}
              </CardHeader>
              <CardContent className="p-4 overflow-x-auto">
                <table className="w-full border-separate border-spacing-1 min-w-[480px] text-xs">
                  <thead>
                    <tr>
                      <th className="text-left text-muted-foreground font-bold pb-1 w-10"/>
                      {heatmapData[0].windows.map(w => (
                        <th key={w.label} className="text-center text-muted-foreground font-semibold pb-1 whitespace-nowrap px-1">{w.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {heatmapData.map(row => (
                      <tr key={row.day}>
                        <td className="font-black text-foreground pr-1 py-0.5">{row.day}</td>
                        {row.windows.map(w => (
                          <td key={w.label} className="px-0.5 py-0.5">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div className={cn("rounded-lg text-center font-bold py-3 select-none transition-transform hover:scale-105 cursor-pointer", heatColor(w.pct))}>
                                  {w.pct}%
                                </div>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-xs">{row.day} {w.label}: {w.pct}% of members available</TooltipContent>
                            </Tooltip>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex flex-wrap items-center gap-3 mt-4 pt-3 border-t border-border/50">
                  <span className="text-[11px] font-semibold text-muted-foreground">Legend:</span>
                  {[["≥80%","bg-emerald-500"],["60–79%","bg-emerald-400/80"],["40–59%","bg-amber-400/80"],["20–39%","bg-orange-400/70"],["<20%","bg-rose-400/60"],["N/A","bg-muted/50"]].map(([l,c]) => (
                    <div key={l} className="flex items-center gap-1.5">
                      <div className={cn("w-3 h-3 rounded", c)}/><span className="text-[10px] text-muted-foreground">{l}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

          ) : topSlots.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
              <AlertCircle size={38} className="text-warning/60"/>
              <p className="text-sm font-bold text-foreground">No available windows found</p>
              <p className="text-xs text-muted-foreground">Try a shorter duration or expand the time window</p>
              <Button size="sm" variant="outline" className="mt-1 gap-1.5" onClick={resetFilters}><RefreshCw size={12}/> Reset Filters</Button>
            </div>

          ) : (
            <>
              {/* ── Best Slot Spotlight ── */}
              {currentSlot && (
                <div className={cn("rounded-2xl border p-5 sm:p-6 transition-all", scoreBg(currentSlot.score))}>
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span className={cn("text-[10px] font-black uppercase tracking-widest flex items-center gap-1", scoreColor(currentSlot.score))}>
                          <TrendingUp size={11}/> #{selectedSlotIdx+1} AI Best Slot
                        </span>
                        {currentSlot.peakHour && (
                          <Badge variant="outline" className="text-[10px] px-1.5 h-4 border-primary/30 text-primary font-mono">⚡ Prime Hour</Badge>
                        )}
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                        {currentSlot.day} · {format12Hour(currentSlot.startTime)} – {format12Hour(currentSlot.endTime)}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-1">{duration} min · Dhaka BST · {currentSlot.consecutiveFreeBlocks} adjacent free windows</p>
                    </div>
                    {/* Score Dial */}
                    <div className={cn("flex flex-col items-center justify-center w-20 h-20 rounded-2xl border-2 shrink-0", scoreBg(currentSlot.score))}>
                      <p className={cn("text-2xl font-black leading-none", scoreColor(currentSlot.score))}>{currentSlot.score}</p>
                      <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider mt-0.5">AI Score</p>
                    </div>
                  </div>

                  {/* Stats row */}
                  <div className="grid grid-cols-3 gap-2 mt-4">
                    {[
                      { val: currentSlot.freeMembers.length,           label: "Free",      dot: "bg-emerald-500", cls: "text-emerald-500", bg: "bg-emerald-500/10 border-emerald-500/25" },
                      { val: currentSlot.conflictingMembers.length,     label: "In Class",  dot: "bg-rose-500",    cls: "text-rose-500",    bg: "bg-rose-500/10   border-rose-500/25"    },
                      { val: currentSlot.missingRoutineMembers.length,  label: "Unknown",   dot: "bg-muted-foreground", cls: "text-muted-foreground", bg: "bg-muted/60 border-border"   },
                    ].map(s => (
                      <div key={s.label} className={cn("rounded-xl border p-2.5 text-center", s.bg)}>
                        <p className={cn("text-2xl font-black", s.cls)}>{s.val}</p>
                        <p className={cn("text-[10px] font-bold uppercase tracking-wide", s.cls)}>{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Progress bar */}
                  <div className="mt-3.5">
                    <div className="flex justify-between text-[11px] text-muted-foreground mb-1">
                      <span>{currentSlot.freeMembers.length} of {candidatePool.length} members available</span>
                      <span className={cn("font-bold", scoreColor(currentSlot.score))}>{currentSlot.score}%</span>
                    </div>
                    <div className="w-full h-2 bg-muted/60 rounded-full overflow-hidden">
                      <div className={cn("h-full rounded-full transition-all duration-700", scoreBar(currentSlot.score))} style={{ width: `${currentSlot.score}%` }}/>
                    </div>
                  </div>

                  {/* Members */}
                  {currentSlot.freeMembers.length > 0 && (
                    <div className="mt-3">
                      <p className="text-[11px] font-semibold text-muted-foreground mb-1.5 flex items-center gap-1"><CheckCircle2 size={11} className="text-emerald-500"/> Free Members</p>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {currentSlot.freeMembers.map(m => (
                          <Badge key={m.id} variant="secondary" className="text-[11px] py-0.5 px-2 gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"/>
                            {(m.name || "Unknown member").split(" ").slice(0, 2).join(" ")}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {currentSlot.conflictingMembers.length > 0 && (
                    <div className="mt-2">
                      <p className="text-[11px] font-semibold text-muted-foreground mb-1.5 flex items-center gap-1"><XCircle size={11} className="text-rose-500"/> Class Conflicts</p>
                      <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
                        {currentSlot.conflictingMembers.map(c => (
                          <Badge key={c.member.id} variant="outline" className="text-[11px] py-0.5 px-2 gap-1 border-rose-500/25">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"/>
                            {(c.member.name || "Unknown member").split(" ").slice(0, 2).join(" ")}
                            {c.conflictCourse && <span className="text-rose-500/70 text-[9px]">({c.conflictCourse})</span>}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-border/30">
                    <Button className="flex-1 min-w-36 gap-2" onClick={() => setScheduleOpen(true)}>
                      <Calendar size={14}/> Export & Schedule
                    </Button>
                    <Button variant="outline" className="gap-1.5" onClick={copyInviteText}>
                      {copied ? <><CheckCircle2 size={13} className="text-emerald-500"/> Copied!</> : <>Copy Invite</>}
                    </Button>
                  </div>
                </div>
              )}

              {/* ── Alternative Slot Cards ── */}
              {topSlots.length > 1 && (
                <div>
                  <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-2 flex items-center gap-1.5">
                    <Clock size={10}/> All Recommended Windows
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {topSlots.map((slot, idx) => (
                      <button key={`${slot.day}-${slot.startTime}`} onClick={() => setSelectedSlotIdx(idx)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition-all hover:shadow-sm",
                          selectedSlotIdx === idx
                            ? "border-primary bg-primary/10 ring-1 ring-primary/30 shadow-sm"
                            : "border-border bg-card hover:border-primary/40"
                        )}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-black text-foreground">{slot.day}</span>
                          {idx === 0 && <span className="text-[8px] font-bold text-primary bg-primary/15 px-1 rounded">BEST</span>}
                        </div>
                        <p className="text-[10px] text-muted-foreground">{format12Hour(slot.startTime)}</p>
                        <p className="text-[10px] text-muted-foreground">–{format12Hour(slot.endTime)}</p>
                        <div className="mt-1.5 w-full h-1 bg-muted/60 rounded-full overflow-hidden">
                          <div className={cn("h-full rounded-full", scoreBar(slot.score))} style={{ width: `${slot.score}%` }}/>
                        </div>
                        <div className="flex items-center justify-between mt-1">
                          <p className="text-[9px] text-muted-foreground">{slot.freeMembers.length}/{candidatePool.length} free</p>
                          <p className={cn("text-[10px] font-bold", scoreColor(slot.score))}>{slot.score}%</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Calendar Export Dialog */}
      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-1">
              <Calendar size={20}/>
            </div>
            <DialogTitle className="text-base font-bold">Export & Schedule Meeting</DialogTitle>
            <DialogDescription className="text-xs">Download .ics file or open directly in Google Calendar.</DialogDescription>
          </DialogHeader>
          {currentSlot && (
            <div className="space-y-3 pt-1">
              <div className="rounded-xl bg-muted/50 border border-border p-3 space-y-1.5 text-xs text-muted-foreground">
                <p className="font-bold text-foreground text-sm">{title}</p>
                <p>📅 <strong>When:</strong> {currentSlot.day} · {format12Hour(currentSlot.startTime)}–{format12Hour(currentSlot.endTime)} (BST)</p>
                <p>👥 <strong>Scope:</strong> {team !== "all" ? team : "All Teams"}{subteam !== "all" ? ` · ${subteam}` : ""}</p>
                <p>✅ <strong>Attendance:</strong> {currentSlot.freeMembers.length}/{candidatePool.length} free ({currentSlot.score}% AI score)</p>
              </div>
              {syncStatus && (
                <p className="text-xs font-medium text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-lg flex items-center gap-1.5">
                  <CheckCircle2 size={13}/> {syncStatus}
                </p>
              )}
              {scheduleError && (
                <p className="text-xs font-medium text-rose-500 bg-rose-500/10 border border-rose-500/20 p-2.5 rounded-lg">
                  {scheduleError}
                </p>
              )}
              {canScheduleMeetings(user.role) && (
                <Button className="w-full gap-2" onClick={scheduleMeeting} disabled={scheduling}>
                  {scheduling ? <><Loader2 size={13} className="animate-spin"/> Scheduling...</> : <><Check size={13}/> Schedule for {subteam !== "all" ? subteam : team !== "all" ? team : "team"}</>}
                </Button>
              )}
              <Button variant={canScheduleMeetings(user.role) ? "outline" : "default"} className="w-full gap-2" onClick={downloadIcsFile}><Upload size={13} className="rotate-180"/> Download .ics File</Button>
              <Button variant="outline" className="w-full gap-2" asChild>
                <a href={`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title + " – CAIR Lab")}&details=${encodeURIComponent("AI-Scheduled via RoverBuddies\nAttendees: " + currentSlot.freeMembers.map(m => m.name).join(", "))}&location=CAIR+Lab+UIU`} target="_blank" rel="noreferrer">
                  <ArrowUpRight size={13}/> Open in Google Calendar
                </a>
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setScheduleOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AnnouncementDialog
        open={announcementOpen}
        onOpenChange={setAnnouncementOpen}
        onSaved={() => announcementsQuery.refresh()}
        teams={teamsList}
        editing={editingAnnouncement}
      />

      <EventDialog
        open={eventOpen}
        onOpenChange={setEventOpen}
        onSaved={() => eventsQuery.refresh()}
        editing={editingEvent}
      />
    </div>
  )
}
