import { useEffect, useRef, useState } from "react"
import { format12Hour } from "@/lib/time"
import { ALL_NAV, NavPage } from "@/routes/navigation"
import { DhakaClockWidget } from "@/components/layout/DhakaClockWidget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { meetingsApi, notificationsApi, routinesApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { roleLabel, useUser } from "@/lib/user-context"
import { Activity, BadgeCheck, Bell, Calendar, CalendarCheck, CalendarPlus, CheckCheck, ChevronDown, ChevronRight, ClipboardCheck, GraduationCap, HelpCircle, LogOut, Megaphone, Menu, Moon, Sparkles, Sun, Upload, User, UserPlus, XCircle, type LucideIcon } from "lucide-react"

export const SEEN_MEETINGS_KEY = "seenMeetingIds"

export function readSeenMeetingIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEEN_MEETINGS_KEY) || "[]")
  } catch {
    return []
  }
}

function timeAgo(value?: string) {
  if (!value) return ""
  const date = new Date(value)
  const ms = Date.now() - date.getTime()
  if (Number.isNaN(ms)) return ""
  if (ms < 60_000) return "just now"
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString("en-GB")
}

function notificationVisual(type: string): { Icon: LucideIcon; tone: string } {
  switch (type) {
    case "task_assigned": return { Icon: ClipboardCheck, tone: "text-primary" }
    case "task_status": return { Icon: Activity, tone: "text-warning" }
    case "skill_request": return { Icon: Sparkles, tone: "text-warning" }
    case "member_request": return { Icon: UserPlus, tone: "text-warning" }
    case "skill_approved": return { Icon: BadgeCheck, tone: "text-success" }
    case "skill_rejected": return { Icon: XCircle, tone: "text-destructive" }
    case "member_approved": return { Icon: BadgeCheck, tone: "text-success" }
    case "announcement": return { Icon: Megaphone, tone: "text-primary" }
    case "event_created": return { Icon: CalendarPlus, tone: "text-success" }
    case "event_assigned": return { Icon: CalendarPlus, tone: "text-success" }
    case "event_checkin": return { Icon: CalendarCheck, tone: "text-primary" }
    case "exam_routine": return { Icon: GraduationCap, tone: "text-destructive" }
    default: return { Icon: Bell, tone: "text-primary" }
  }
}

function destinationFor(type: string, isManager: boolean): NavPage {
  if (type === "member_request" || type === "skill_request") return "manage-members"
  if (type === "member_approved" || type.startsWith("skill_")) return "members"
  if (type === "meeting_scheduled") return isManager ? "meeting-planner" : "dashboard"
  if (type === "announcement" || type === "event_created" || type === "event_assigned" || type === "event_checkin" || type === "exam_routine") {
    return "my-tasks"
  }
  return isManager ? "projects" : "my-tasks"
}

export function NotificationsMenu({ routineVersion, onUploadRoutine, onNavigate }: {
  routineVersion: number
  onUploadRoutine: () => void
  onNavigate: (page: NavPage) => void
}) {
  const user = useUser()
  const isManager = user.role !== "member"
  const routineQuery = useCachedQuery("routine:mine", () => routinesApi.getMyRoutine())
  const meetingsQuery = useCachedQuery("meetings", () => meetingsApi.getMeetings())
  const [seenIds, setSeenIds] = useState<string[]>(readSeenMeetingIds)
  const routineSlots: any[] | null = routineQuery.data !== undefined ? (Array.isArray(routineQuery.data) ? routineQuery.data : []) : null
  const meetings: any[] = Array.isArray(meetingsQuery.data) ? meetingsQuery.data : []
  const dbNotifQuery = useCachedQuery("notifications", () => notificationsApi.list())
  const dbNotifs: any[] = dbNotifQuery.data?.items || []
  const dbUnread = dbNotifQuery.data?.unread || 0
  const summary = dbNotifQuery.data?.summary

  const refreshRef = useRef(dbNotifQuery.refresh)
  refreshRef.current = dbNotifQuery.refresh

  // Keep the bell current while the app stays open (new requests/assignments
  // can arrive from another browser at any time).
  useEffect(() => {
    const interval = window.setInterval(() => refreshRef.current(), 30_000)
    const onFocus = () => refreshRef.current()
    window.addEventListener("focus", onFocus)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener("focus", onFocus)
    }
  }, [])

  const routinePending = routineSlots !== null && routineSlots.length === 0
  const unreadMeetings = meetings.filter(m => !seenIds.includes(m.id))
  const hasActivity = routinePending || unreadMeetings.length > 0 || dbUnread > 0

  const markMeetingsSeen = (open: boolean) => {
    if (!open) return
    const ids = meetings.map(m => m.id)
    localStorage.setItem(SEEN_MEETINGS_KEY, JSON.stringify(ids))
    setSeenIds(ids)
  }

  const openNotification = async (n: any) => {
    if (!n.read) {
      await notificationsApi.markRead(n.id)
      refreshRef.current()
    }
    onNavigate(destinationFor(String(n.type || ""), isManager))
  }

  const markAllRead = async () => {
    await notificationsApi.markAllRead()
    refreshRef.current()
  }

  const summaryRows = summary ? [
    { key: "status", label: "Task status changes (24h)", count: summary.taskStatusChanges24h, Icon: Activity, page: "projects" as NavPage },
    { key: "assigned", label: "New task assignments (24h)", count: summary.newTaskAssignments24h, Icon: ClipboardCheck, page: "projects" as NavPage },
    { key: "members", label: "Pending member requests", count: summary.pendingMemberRequests, Icon: UserPlus, page: "manage-members" as NavPage },
    { key: "skills", label: "Pending skill requests", count: summary.pendingSkillRequests, Icon: Sparkles, page: "manage-members" as NavPage },
  ] : []

  return (
    <DropdownMenu onOpenChange={(open) => { markMeetingsSeen(open); if (open) refreshRef.current() }}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="w-8 h-8 relative" aria-label="Notifications">
          <Bell size={15} />
          {dbUnread > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-0.5 rounded-full bg-destructive text-[9px] font-semibold text-destructive-foreground flex items-center justify-center">
              {dbUnread > 9 ? "9+" : dbUnread}
            </span>
          )}
          {routinePending || unreadMeetings.length > 0 ? (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-warning ring-1 ring-card" />
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[320px] max-h-[75vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <DropdownMenuLabel className="p-0">Notifications</DropdownMenuLabel>
          {dbUnread > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              <CheckCheck size={12} /> Mark all read
            </button>
          )}
        </div>
        <DropdownMenuSeparator />

        {summary && (
          <>
            <div className="px-2 py-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Manager overview</p>
              <div className="mt-1.5 grid grid-cols-1 gap-0.5">
                {summaryRows.map(({ key, label, count, Icon, page }) => (
                  <DropdownMenuItem key={key} className="items-center gap-2 py-1.5" onClick={() => onNavigate(page)}>
                    <Icon size={13} className={count > 0 ? "text-warning shrink-0" : "text-muted-foreground shrink-0"} />
                    <span className="flex-1 text-[11px] text-muted-foreground">{label}</span>
                    <span className={`text-xs font-semibold ${count > 0 ? "text-foreground" : "text-muted-foreground"}`}>{count}</span>
                  </DropdownMenuItem>
                ))}
              </div>
            </div>
            <DropdownMenuSeparator />
          </>
        )}

        {routinePending && (
          <>
            <DropdownMenuItem onClick={onUploadRoutine} className="items-start gap-2.5 py-2.5">
              <Upload size={14} className="mt-0.5 text-primary shrink-0" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-foreground">Class routine upload pending</p>
                <p className="text-[11px] text-muted-foreground">Upload your UCAM routine so your availability can be calculated. Click to upload.</p>
              </div>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}

        {dbNotifs.length > 0 && (
          <>
            <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Activity</div>
            {dbNotifs.map((n: any) => {
              const { Icon, tone } = notificationVisual(String(n.type || ""))
              return (
                <DropdownMenuItem key={n.id} onClick={() => openNotification(n)} className="items-start gap-2.5 py-2.5">
                  <span className="relative mt-0.5 shrink-0">
                    <Icon size={14} className={tone} />
                  </span>
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={`text-xs truncate ${n.read ? "font-medium text-muted-foreground" : "font-semibold text-foreground"}`}>{n.title}</p>
                      <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(n.createdAt)}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">{n.message}</p>
                  </div>
                </DropdownMenuItem>
              )
            })}
            <DropdownMenuSeparator />
          </>
        )}

        {meetings.map(m => (
          <DropdownMenuItem key={m.id} className="items-start gap-2.5 py-2.5" onClick={() => onNavigate(isManager ? "meeting-planner" : "dashboard")}>
            <Calendar size={14} className="mt-0.5 text-primary shrink-0" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-semibold text-foreground truncate">New meeting: {m.title}</p>
              <p className="text-[11px] text-muted-foreground">{m.day} · {format12Hour(m.startTime)}–{format12Hour(m.endTime)} · {m.subteamName || m.teamName}</p>
            </div>
          </DropdownMenuItem>
        ))}
        {meetings.length > 0 && <DropdownMenuSeparator />}

        {!hasActivity && dbNotifs.length === 0 && meetings.length === 0 && (
          <div className="px-2 py-3 text-xs text-muted-foreground">You're all caught up.</div>
        )}
        {dbNotifQuery.error && (
          <div className="px-2 py-2 text-[11px] text-destructive">Could not refresh notifications.</div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function TopBar({ page, onSignOut, onOpenProfile, onToggleMobileMenu, routineVersion, onUploadRoutine, onNavigate }: {
  page: NavPage; onSignOut: () => void; onOpenProfile: () => void; onToggleMobileMenu: () => void
  routineVersion: number; onUploadRoutine: () => void; onNavigate: (page: NavPage) => void
}) {
  const user = useUser()
  const label = ALL_NAV.find(n => n.id === page)?.label

  return (
    <header className="fixed top-0 left-0 right-0 md:left-56 z-20 h-14 flex items-center gap-2 px-4 sm:px-6 border-b bg-card/80 backdrop-blur-md">
      <Button variant="ghost" size="icon" className="h-8 w-8 md:hidden mr-1" onClick={onToggleMobileMenu}>
        <Menu size={18} />
      </Button>
      <span className="text-xs text-muted-foreground hidden sm:inline">CAIR Lab</span>
      <ChevronRight size={12} className="text-muted-foreground hidden sm:inline" />
      <span className="text-sm font-medium text-foreground truncate max-w-[120px] sm:max-w-none">{label}</span>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <DhakaClockWidget/>
        <Badge variant="success" className="gap-1.5 text-[11px] px-2 hidden sm:inline-flex">
          <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse inline-block" />
          <span>Live</span>
        </Badge>
        <Separator orientation="vertical" className="h-5 mx-0.5 sm:mx-1" />
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Toggle theme" onClick={() => {
          const isLight = document.documentElement.classList.toggle("light")
          localStorage.setItem("theme", isLight ? "light" : "dark")
        }}>
          <Sun size={15} className="hidden dark:block" />
          <Moon size={15} className="block dark:hidden" />
        </Button>
        <NotificationsMenu routineVersion={routineVersion} onUploadRoutine={onUploadRoutine} onNavigate={onNavigate} />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="gap-2 h-8 px-1.5 sm:px-2" aria-label="Account menu">
              <Avatar className="w-6 h-6">
                <AvatarFallback className="text-[10px] bg-primary text-primary-foreground">{user.initials}</AvatarFallback>
              </Avatar>
              <span className="text-sm font-medium hidden sm:inline">{user.name}</span>
              <ChevronDown size={13} className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>
              <p className="text-sm font-medium">{user.name}</p>
              <p className="text-xs text-muted-foreground font-mono">{roleLabel(user.role)}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onOpenProfile}><User size={14} />My Profile</DropdownMenuItem>
            <DropdownMenuItem><HelpCircle size={14} />Help</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onSignOut}>
              <LogOut size={14} />Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
