import { format12Hour } from "@/lib/time"
import { Badge } from "@/components/ui/badge"
import { Calendar } from "lucide-react"

export function MeetingBanner({ meetings }: { meetings: any[] }) {
  if (meetings.length === 0) return null
  const latest = meetings[0]
  const scope = latest.subteamName ? `${latest.teamName} · ${latest.subteamName}` : `${latest.teamName} · Whole team`

  return (
    <div className="p-4 sm:p-5 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/10 via-card to-card shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-2.5 rounded-xl bg-primary/15 text-primary shrink-0">
          <Calendar size={18} />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Scheduled Meeting</p>
          <h2 className="text-base sm:text-lg font-bold text-foreground truncate">{latest.title}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            <strong className="text-foreground">{latest.day}</strong> · {format12Hour(latest.startTime)}–{format12Hour(latest.endTime)} BST · {scope}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Scheduled by {latest.createdByName || "a manager"} · {latest.attendeeCount} attendee{latest.attendeeCount === 1 ? "" : "s"} free
            {meetings.length > 1 && ` · +${meetings.length - 1} more`}
          </p>
        </div>
      </div>
      <Badge variant="outline" className="self-start sm:self-center border-primary/30 text-primary font-mono text-[10px] shrink-0">
        {latest.subteamName ? "Subteam" : "Team"} meeting
      </Badge>
    </div>
  )
}
