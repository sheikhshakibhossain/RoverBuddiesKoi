import { useState, useEffect, useMemo } from "react"
import { RoutineRestrictionBanner } from "@/components/banners/RoutineRestrictionBanner"
import { WhatsAppMissingBanner } from "@/components/banners/WhatsAppMissingBanner"
import { StatCard } from "@/components/common/StatCard"
import { MemberAvatar, StatusBadge } from "@/components/common/StatusBadge"
import { MeetingBanner } from "@/components/dashboard/MeetingBanner"
import { AnnouncementBanner } from "@/components/dashboard/AnnouncementBanner"
import { MyAvailabilityCard } from "@/components/dashboard/MyAvailabilityCard"
import { MyTasksCard } from "@/components/dashboard/MyTasksCard"
import { PendingApprovals } from "@/components/dashboard/PendingApprovals"
import { WhatsAppPromptDialog } from "@/components/dialogs/WhatsAppPromptDialog"
import { MemberDialog } from "@/components/member/MemberDialog"
import { enrichMemberWithLiveStatus, isFreeAt } from "@/lib/availability"
import { HOURS } from "@/lib/constants"
import { format12Hour, formatDhakaDate, formatDhakaTime, formatDhakaTime12, formatDhakaTime24, getDhakaTimeParts, getGreeting, getTodayDayOfWeek } from "@/lib/time"
import { AvailStatus, DayOfWeek, Member } from "@/types/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { NavPage } from "@/routes/navigation"
import { meetingsApi, membersApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { subteamScope, teamScope, useUser } from "@/lib/user-context"
import { cn } from "@/lib/utils"
import { isValidWhatsapp, whatsappLink } from "@/lib/whatsapp"
import { AlertCircle, Bug, CheckCircle2, Clock, MessageCircle, RefreshCw, Shield, Upload, XCircle, Zap } from "lucide-react"

export function DashboardPage({ onUploadRoutine, onNavigate }: { onUploadRoutine: () => void; onNavigate: (page: NavPage) => void }) {
  const user = useUser()
  const tScope = teamScope(user)
  const stScope = subteamScope(user)
  const membersQuery = useCachedQuery("members:{}", () => membersApi.getMembers())
  const meetingsQuery = useCachedQuery("meetings", () => meetingsApi.getMeetings())
  const [liveTick, setLiveTick] = useState(0)
  const [dhakaNow, setDhakaNow] = useState<Date>(new Date())
  const membersList = useMemo<Member[]>(
    () => (membersQuery.data || []).map(enrichMemberWithLiveStatus),
    [membersQuery.data, liveTick]
  )
  const meetings: any[] = Array.isArray(meetingsQuery.data) ? meetingsQuery.data : []
  const loadData = () => membersQuery.refresh()

  useEffect(() => {
    const timer = setInterval(() => setLiveTick(t => t + 1), 15000)
    const clockTimer = setInterval(() => {
      setDhakaNow(new Date())
    }, 1000)
    return () => {
      clearInterval(timer)
      clearInterval(clockTimer)
    }
  }, [])

  const pool = membersList.filter(m => {
    if (tScope && m.team !== tScope) return false
    if (stScope && !m.subteams.includes(stScope)) return false
    return true
  })

  const [tab, setTab] = useState<AvailStatus | "all">("all")
  const [selected, setSelected] = useState<Member | null>(null)
  const canManage = user.role === "dev" || user.role === "org-owner" || user.role === "team-manager" || user.role === "subteam-manager"
  const isMember = user.role === "member"
  const myRow = membersList.find(m => m.id === user.id)
  const viewLabel = user.role === "dev" ? "Developer view"
    : user.role === "org-owner" ? "Organization view"
    : user.role === "team-manager" ? "Team view"
    : user.role === "subteam-manager" ? "Subteam view"
    : "My view"
  const free = pool.filter(m => m.status === "free").length
  const inClass = pool.filter(m => m.status === "in-class").length
  const soon = pool.filter(m => m.status === "soon").length
  const missing = pool.filter(m => m.status === "missing").length
  const shown = tab === "all" ? pool : pool.filter(m => m.status === tab)

  const subteams = [...new Set(pool.flatMap(m => m.subteams))]

  // For "becoming free next" — in-class members sorted by least remaining time
  const becomingFree = pool.filter(m => m.status === "in-class" && m.remainingMin !== undefined)
    .sort((a, b) => (a.remainingMin ?? 99) - (b.remainingMin ?? 99))

  const isMemberMissing = user.role === "member" && pool.find(m => m.name === user.name)?.status === "missing"
  const isWhatsAppMissing = !isValidWhatsapp(user.whatsapp)
  const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false)

  // Auto popup on dashboard mount if WhatsApp is missing and not dismissed in this session
  useEffect(() => {
    if (isWhatsAppMissing) {
      const dismissed = sessionStorage.getItem("dismissed_whatsapp_prompt")
      if (!dismissed) {
        const t = setTimeout(() => {
          setWhatsAppModalOpen(true)
        }, 500)
        return () => clearTimeout(t)
      }
    }
  }, [isWhatsAppMissing])

  return (
    <div className="space-y-5">
      {/* Top Banner & Auto-Popup if WhatsApp Number is Missing */}
      {isWhatsAppMissing && (
        <WhatsAppMissingBanner onOpenModal={() => setWhatsAppModalOpen(true)} />
      )}
      <WhatsAppPromptDialog open={whatsAppModalOpen} onOpenChange={setWhatsAppModalOpen} />

      {isMemberMissing && <RoutineRestrictionBanner onUpload={onUploadRoutine} />}

      <AnnouncementBanner onNavigate={onNavigate} />

      <MeetingBanner meetings={meetings} />

      {/* Dashboard Live Hero Clock Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-card via-card/90 to-primary/5 border border-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {getGreeting(dhakaNow)}, {(user.name || "there").split(" ")[0]}
            </h1>
            <span className="w-2.5 h-2.5 rounded-full bg-success animate-pulse shrink-0" title="Real-time Live Sync" />
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            {viewLabel} · {tScope ?? "CAIR Lab"}{stScope ? ` · ${stScope}` : ""} · University Real-Time Class Availability
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Prominent Live Dhaka Clock Card */}
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-background/80 backdrop-blur-md border border-primary/20 font-mono shadow-sm">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Clock size={20} className="animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xl sm:text-2xl font-black text-foreground tracking-tight font-mono">
                  {formatDhakaTime24(dhakaNow)}
                </span>
                <span className="text-xs font-semibold text-muted-foreground">
                  ({formatDhakaTime12(dhakaNow)})
                </span>
                <Badge variant="default" className="text-[10px] px-1.5 py-0 h-4 font-semibold">
                  BST (UTC+6)
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground font-sans mt-0.5">
                {formatDhakaDate(dhakaNow)}
              </p>
            </div>
          </div>

          <Button variant="outline" size="sm" className="gap-1.5 h-11 px-3.5" onClick={loadData}>
            <RefreshCw size={14} /> Refresh
          </Button>
        </div>
      </div>

      <Card className="border-dashed">
        <CardContent className="flex flex-col sm:flex-row sm:items-center gap-3 py-3.5">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground">Found a bug or have a feature idea?</p>
            <p className="text-xs text-muted-foreground mt-0.5">Report it here — anyone can submit, and the team will track it.</p>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => onNavigate("report-issue")}>
            <Bug size={13} className="text-warning" /> Report an Issue
          </Button>
        </CardContent>
      </Card>

      <PendingApprovals />

      {/* Members see their own availability; managers see scope statistics */}
      {isMember ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <MyAvailabilityCard member={myRow} />
          <MyTasksCard onViewAll={() => onNavigate("my-tasks")} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Free Now" value={free} sub={`${Math.round((free / Math.max(pool.length, 1)) * 100)}% of scope`} icon={<CheckCircle2 size={16} />} variant="success" />
            <StatCard label="In Class" value={inClass} sub="Currently unavailable" icon={<XCircle size={16} />} variant="destructive" />
            <StatCard label="Class Soon" value={soon} sub="Free within 30 min" icon={<AlertCircle size={16} />} variant="warning" />
            <StatCard label="No Routine" value={missing} sub="Action required" icon={<Shield size={16} />} variant="muted" />
          </div>
          <MyTasksCard onViewAll={() => onNavigate("my-tasks")} />
        </>
      )}

      {/* Member view: personal summary instead of org-wide analytics */}
      {isMember && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Your Subteam Today{stScope ? ` · ${stScope}` : ""}</CardTitle>
            <CardDescription className="text-xs">Your availability context — full team analytics are managed by your managers</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: "Free Now", value: free },
                { label: "In Class", value: inClass },
                { label: "Class Soon", value: soon },
                { label: "No Routine", value: missing },
              ].map(s => (
                <div key={s.label} className="p-2.5 rounded-lg bg-muted text-center">
                  <p className="text-lg font-black font-mono text-foreground">{s.value}</p>
                  <p className="text-[10px] text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              Focus on your pending tasks above. Go to <span className="font-medium text-foreground">My Space</span> to update their status, and <span className="font-medium text-foreground">Members</span> to see your subteam.
            </p>
          </CardContent>
        </Card>
      )}

      {!isMember && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Live table */}
        <Card className="col-span-1 lg:col-span-2">
          <CardHeader className="pb-0">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  Live Availability
                  <Badge variant="secondary" className="text-[11px] font-mono px-2">{shown.length}/{pool.length}</Badge>
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">Live at {formatDhakaTime(dhakaNow)} BST · click a member to view details</CardDescription>
              </div>
              <Tabs value={tab} onValueChange={v => setTab(v as typeof tab)}>
                <TabsList className="h-8">
                  <TabsTrigger value="all" className="text-xs px-2.5">All</TabsTrigger>
                  <TabsTrigger value="free" className="text-xs px-2.5">Free</TabsTrigger>
                  <TabsTrigger value="in-class" className="text-xs px-2.5">Busy</TabsTrigger>
                  <TabsTrigger value="soon" className="text-xs px-2.5">Soon</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </CardHeader>
          <CardContent className="pt-3 pb-0">
            <ScrollArea className="h-[520px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-3">Member</TableHead>
                    <TableHead>Subteam</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="font-mono text-[11px]">Next Change</TableHead>
                    <TableHead className="font-mono text-[11px]">Remaining</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">
                        No member availability data yet. Upload class routines or register team members to populate real data.
                      </TableCell>
                    </TableRow>
                  ) : (
                    shown.map(m => (
                      <TableRow
                        key={m.id}
                        className="cursor-pointer hover:bg-muted/50 transition-colors"
                        onClick={() => setSelected(m)}
                      >
                        <TableCell className="pl-3">
                          <div className="flex items-center gap-2.5">
                            <MemberAvatar member={m} size="sm" />
                            <span className="text-sm font-medium hover:underline">{m.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{m.subteams[0]}</TableCell>
                        <TableCell><StatusBadge status={m.status} /></TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{m.nextChange}</TableCell>
                        <TableCell>
                          {m.status === "in-class" && m.remainingMin !== undefined
                            ? <span className="text-xs font-mono text-destructive flex items-center gap-1"><Clock size={10} />{m.remainingMin}m left</span>
                            : <span className="text-xs text-muted-foreground/40">—</span>
                          }
                        </TableCell>
                        <TableCell onClick={e => e.stopPropagation()}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button variant="ghost" size="icon" className="w-7 h-7" asChild>
                                <a href={whatsappLink(m.whatsapp)} target="_blank" rel="noreferrer">
                                  <MessageCircle size={13} />
                                </a>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>WhatsApp {m.name}</TooltipContent>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Right column */}
        <div className="flex flex-col gap-4">
          {/* AI Time-Availability Prediction Card */}
          {pool.length > 0 && (() => {
            const today = getTodayDayOfWeek()
            const daysArr: DayOfWeek[] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
            const tomIdx = (daysArr.indexOf(today) + 1) % 7
            const tomDay = daysArr[tomIdx]

            // Find today's peak hour
            let todayPeak = { hour: "14:00", free: 0 }
            HOURS.forEach(h => {
              const freeCount = pool.filter(m => isFreeAt(m, today, h)).length
              if (freeCount > todayPeak.free) todayPeak = { hour: h, free: freeCount }
            })

            // Find tomorrow's peak hour
            let tomPeak = { hour: "11:00", free: 0 }
            HOURS.forEach(h => {
              const freeCount = pool.filter(m => isFreeAt(m, tomDay, h)).length
              if (freeCount > tomPeak.free) tomPeak = { hour: h, free: freeCount }
            })

            const todayPct = Math.round((todayPeak.free / Math.max(pool.length, 1)) * 100)
            const tomPct = Math.round((tomPeak.free / Math.max(pool.length, 1)) * 100)

            return (
              <Card className="border-primary/20 bg-gradient-to-br from-card via-card to-primary/5 shadow-xs">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-1.5 font-bold">
                      <Zap size={14} className="text-primary animate-pulse" /> AI Availability Prediction
                    </CardTitle>
                    <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">
                      Dhaka BST
                    </Badge>
                  </div>
                  <CardDescription className="text-xs">Predictive attendance windows from class routines</CardDescription>
                </CardHeader>
                <CardContent className="pt-0 space-y-2.5">
                  <div className="p-2.5 rounded-xl bg-success/10 border border-success/20 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-success">Today&#39;s Peak Window ({today})</p>
                      <p className="text-sm font-bold text-foreground mt-0.5">{format12Hour(todayPeak.hour)}</p>
                    </div>
                    <div className="text-right">
                      <Badge variant="success" className="font-mono text-xs">{todayPct}% Free</Badge>
                      <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">{todayPeak.free}/{pool.length} members</p>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-muted/60 border border-border flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Tomorrow&#39;s Peak ({tomDay})</p>
                      <p className="text-sm font-bold text-foreground mt-0.5">{format12Hour(tomPeak.hour)}</p>
                    </div>
                    <div className="text-right">
                      <Badge variant="secondary" className="font-mono text-xs">{tomPct}% Free</Badge>
                      <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">{tomPeak.free}/{pool.length} members</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })()}

          {/* Becoming free next */}
          {becomingFree.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <Clock size={13} className="text-warning" /> Becoming Free Next
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0 space-y-2">
                {becomingFree.slice(0, 3).map(m => (
                  <div
                    key={m.id}
                    className="flex items-center gap-2.5 p-1.5 -mx-1.5 rounded-lg cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => setSelected(m)}
                  >
                    <MemberAvatar member={m} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-foreground truncate hover:underline">{m.name}</p>
                      <p className="text-[10px] text-muted-foreground">{m.nextChange}</p>
                    </div>
                    <span className="text-[10px] font-mono text-warning shrink-0">{m.remainingMin}m</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Bar chart — computed from live members data */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Today&#39;s Availability ({getTodayDayOfWeek()})</CardTitle>
              <CardDescription className="text-xs">Members free per hour · Dhaka Time (BST)</CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {pool.length === 0 ? (
                <div className="h-20 flex items-center justify-center">
                  <p className="text-xs text-muted-foreground">No members yet</p>
                </div>
              ) : (() => {
                const today = getTodayDayOfWeek()
                const chartSlots = HOURS.map(h => {
                  const freeCount = pool.filter(m => isFreeAt(m, today, h)).length
                  return { t: h, v: freeCount }
                })
                const maxV = Math.max(...chartSlots.map(s => s.v), 1)
                const nowH = `${getDhakaTimeParts().hours.toString().padStart(2, "0")}:00`
                return (
                  <div className="flex items-end gap-1 h-20">
                    {chartSlots.map(s => {
                      const pct = s.v / maxV
                      const isNow = s.t === nowH
                      const barClass = isNow ? "bg-primary"
                        : pct > 0.7 ? "bg-success/60" : pct > 0.4 ? "bg-warning/60" : "bg-destructive/60"
                      return (
                        <Tooltip key={s.t}>
                          <TooltipTrigger asChild>
                            <div className="flex-1 flex flex-col items-center gap-1 cursor-default">
                              <div className={cn("w-full rounded-t-sm transition-all", barClass, !isNow && "opacity-70 hover:opacity-100")}
                                style={{ height: `${Math.max(pct * 76, 2)}px` }} />
                              <span className={cn("text-[9px] font-mono", isNow ? "text-primary font-bold" : "text-muted-foreground")}>
                                {s.t.slice(0, 2)}
                              </span>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>{s.v}/{pool.length} free at {format12Hour(s.t)}</TooltipContent>
                        </Tooltip>
                      )
                    })}
                  </div>
                )
              })()}
            </CardContent>
          </Card>

          {/* By subteam */}
          <Card className="flex-1">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">By Subteam</CardTitle>
              <CardDescription className="text-xs">Members free right now</CardDescription>
            </CardHeader>
            <CardContent className="pt-0 space-y-3">
              {subteams.map(sub => {
                const total = pool.filter(m => m.subteams.includes(sub)).length
                const freeNow = pool.filter(m => m.subteams.includes(sub) && m.status === "free").length
                if (!total) return null
                const pct = Math.round((freeNow / total) * 100)
                return (
                  <div key={sub}>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-medium text-foreground">{sub}</span>
                      <span className="text-muted-foreground font-mono">{freeNow}/{total} · {pct}%</span>
                    </div>
                    <Progress value={pct} className="h-1.5 bg-secondary" indicatorClassName="bg-success" />
                  </div>
                )
              })}
            </CardContent>
          </Card>
        </div>
      </div>
      )}

      <MemberDialog
        member={selected}
        open={!!selected}
        onOpenChange={o => !o && setSelected(null)}
      />
    </div>
  )
}
