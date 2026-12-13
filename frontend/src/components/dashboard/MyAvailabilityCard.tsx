import { StatusBadge } from "@/components/common/StatusBadge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { getTodayDayOfWeek } from "@/lib/time"
import { Member } from "@/types/app"
import { Clock } from "lucide-react"

// Member dashboard: the current user's own availability and today's classes
export function MyAvailabilityCard({ member }: { member: Member | undefined }) {
  const today = getTodayDayOfWeek()
  if (!member) {
    return (
      <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Loading your availability...</CardContent></Card>
    )
  }
  const todaySlots = member.schedule.filter(s => s.day === today)

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2"><Clock size={15} className="text-primary" /> My Availability</CardTitle>
            <CardDescription className="text-xs mt-0.5">Your class routine right now · Dhaka time</CardDescription>
          </div>
          <StatusBadge status={member.status} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2.5 rounded-lg bg-muted">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">Now</p>
            <p className="text-xs font-medium text-foreground">{member.currentClass || (member.status === "missing" ? "No routine uploaded" : "Free")}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-muted">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">Next change</p>
            <p className="text-xs font-mono text-foreground">{member.nextChange}</p>
          </div>
        </div>
        {member.status === "in-class" && member.remainingMin !== undefined && (
          <Progress value={((90 - member.remainingMin) / 90) * 100} className="h-1.5 bg-destructive/20" indicatorClassName="bg-destructive" />
        )}
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Today ({today})</p>
          {todaySlots.length === 0 ? (
            <p className="text-xs text-muted-foreground">No classes today.</p>
          ) : todaySlots.map((s, i) => (
            <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-1.5">
              <span className="text-xs font-medium text-foreground truncate">{s.course}</span>
              <Badge variant="outline" className="text-[10px] font-mono shrink-0">{s.startTime}–{s.endTime}</Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
