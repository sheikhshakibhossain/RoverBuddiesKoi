import { Megaphone, CalendarDays, MapPin, Clock, ArrowRight, Bell, Check, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { announcementsApi, eventsApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"
import { toast } from "@/lib/toast"
import { format12Hour } from "@/lib/time"
import type { NavPage } from "@/routes/navigation"

function todayStr(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// One announcement card at the top of the dashboard: the latest notice plus
// any upcoming event / dated announcement, mirrored into notifications.
export function AnnouncementBanner({ onNavigate }: { onNavigate: (page: NavPage) => void }) {
  const user = useUser()
  const announcementsQuery = useCachedQuery("announcements", () => announcementsApi.list())
  const eventsQuery = useCachedQuery("events", () => eventsApi.list())

  const announcements: any[] = Array.isArray(announcementsQuery.data) ? announcementsQuery.data : []
  const events: any[] = Array.isArray(eventsQuery.data) ? eventsQuery.data : []
  const today = todayStr()

  const upcomingEvents = events
    .filter(e => Array.isArray(e.dates) && e.dates.some((d: any) => String(d.date) >= today))
    .sort((a, b) => {
      const nextDate = (e: any) => (e.dates || []).map((d: any) => String(d.date)).filter((d: string) => d >= today).sort()[0] || "9999"
      return nextDate(a).localeCompare(nextDate(b))
    })
  const nextEvent = upcomingEvents[0] || null

  const upcomingAnnouncements = announcements
    .filter(a => a.date && a.date >= today)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
  const nextAnnouncement = upcomingAnnouncements[0] || null

  // Latest notice with no date is still worth showing at the top.
  const latestNotice = announcements.find(a => !a.date) || announcements[0] || null

  if (!latestNotice && !nextEvent && !nextAnnouncement) return null

  const eventNextDate = nextEvent
    ? (nextEvent.dates || []).map((d: any) => String(d.date)).filter((d: string) => d >= today).sort()[0]
    : null

  const canCheckin =
    !!nextEvent &&
    Array.isArray(nextEvent.memberIds) &&
    nextEvent.memberIds.includes(user.id) &&
    nextEvent.allowCheckin !== false &&
    (!nextEvent.checkinDeadline || new Date(nextEvent.checkinDeadline).getTime() >= Date.now())

  const respond = async (status: "GOING" | "DECLINED") => {
    if (!nextEvent) return
    try {
      await eventsApi.checkin(nextEvent.id, status)
      toast.success(status === "GOING" ? "Checked in — you're going." : "Marked as not going.")
      eventsQuery.refresh()
    } catch (e: any) {
      toast.error(e?.message || "Could not check in.")
    }
  }

  return (
    <div className="rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/10 via-card to-card p-4 sm:p-5 shadow-xs">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-primary/15 text-primary shrink-0">
              <Megaphone size={16} />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Announcements</p>
              <p className="text-sm font-bold text-foreground">Lab notice board</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" className="text-xs gap-1.5 h-8 text-muted-foreground" onClick={() => onNavigate("my-tasks")}>
            Open <ArrowRight size={12} />
          </Button>
        </div>

        {latestNotice && (
          <div className="rounded-xl border border-border bg-card/70 p-3">
            <div className="flex items-start gap-2.5">
              <Bell size={14} className="text-primary shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">{latestNotice.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{latestNotice.message}</p>
                {(latestNotice.date || latestNotice.startTime) && (
                  <p className="text-[11px] text-muted-foreground mt-1 font-mono flex items-center gap-1.5 flex-wrap">
                    {latestNotice.date && <span>{latestNotice.date}</span>}
                    {latestNotice.startTime && (
                      <span className="flex items-center gap-1"><Clock size={10} />{format12Hour(latestNotice.startTime)}{latestNotice.endTime ? ` – ${format12Hour(latestNotice.endTime)}` : ""}</span>
                    )}
                    {latestNotice.teamName && <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4">{latestNotice.teamName}</Badge>}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {nextEvent && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 flex items-start gap-2.5">
            <CalendarDays size={14} className="text-emerald-500 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-foreground truncate">{nextEvent.name}</p>
                <Badge variant="success" className="text-[9px] px-1.5 py-0 h-4">Upcoming event</Badge>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                <span className="font-mono">{eventNextDate}</span>
                <span className="flex items-center gap-1"><MapPin size={10} />{nextEvent.location}</span>
              </p>
              {canCheckin && (
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-[10px] text-muted-foreground mr-0.5">Going?</span>
                  <Button size="sm" variant={nextEvent.myStatus === "GOING" ? "default" : "outline"} className="h-6 px-2 text-[10px] gap-0.5" onClick={() => respond("GOING")}>
                    <Check size={9} /> Yes
                  </Button>
                  <Button size="sm" variant={nextEvent.myStatus === "DECLINED" ? "destructive" : "outline"} className="h-6 px-2 text-[10px] gap-0.5" onClick={() => respond("DECLINED")}>
                    <X size={9} /> No
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {!nextEvent && nextAnnouncement && nextAnnouncement.id !== latestNotice?.id && (
          <div className="rounded-xl border border-warning/25 bg-warning/5 p-3 flex items-start gap-2.5">
            <CalendarDays size={14} className="text-warning shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">{nextAnnouncement.title}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                {nextAnnouncement.date}{nextAnnouncement.startTime ? ` · ${format12Hour(nextAnnouncement.startTime)}` : ""}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
