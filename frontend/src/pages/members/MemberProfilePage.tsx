import { StatusBadge } from "@/components/common/StatusBadge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DAYS } from "@/lib/constants"
import { membersApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { ClassSlot } from "@/types/app"
import { ArrowLeft, CalendarRange, Clock } from "lucide-react"

export function MemberProfilePage({ memberId, onBack }: { memberId: string; onBack: () => void }) {
  const profileQuery = useCachedQuery(`member:${memberId}`, () => membersApi.getMemberById(memberId))
  const p: any = profileQuery.data

  if (profileQuery.loading) {
    return <Card><CardContent className="py-16 text-center text-sm text-muted-foreground animate-pulse">Loading profile...</CardContent></Card>
  }
  if (!p) {
    return (
      <Card><CardContent className="py-16 text-center space-y-3">
        <p className="text-sm font-medium text-foreground">Profile not available</p>
        <p className="text-xs text-muted-foreground">This member is outside your team or no longer exists.</p>
        <Button variant="outline" size="sm" onClick={onBack}>Back to members</Button>
      </CardContent></Card>
    )
  }

  const details: { label: string; value: string }[] = [
    { label: "Batch", value: p.batch || "—" },
    { label: "Team", value: p.team || "—" },
    { label: "Subteam(s)", value: (p.subteams || []).join(", ") || "—" },
    { label: "University Email", value: p.universityEmail || "—" },
    { label: "WhatsApp", value: p.whatsapp || "—" },
    { label: "Date of Birth", value: p.dateOfBirth || "—" },
  ]

  // Detailed weekly routine — the backend only returns it for this member's
  // subteam manager / team lead (or an org owner). Regular members get [].
  const routine: ClassSlot[] = p.canViewRoutine && Array.isArray(p.routine) ? p.routine : []
  const routineByDay = DAYS
    .map(day => ({
      day,
      slots: routine.filter(s => s.day === day).sort((a, b) => a.startTime.localeCompare(b.startTime)),
    }))
    .filter(g => g.slots.length > 0)

  // Today's classes + exams (returned for everyone, exam-aware).
  const todayRoutine: any[] = Array.isArray(p.todayRoutine) ? p.todayRoutine : []
  const examRoutine: any[] = Array.isArray(p.examRoutine) ? p.examRoutine : []

  return (
    <div className="space-y-5 max-w-4xl">
      <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground -ml-2" onClick={onBack}>
        <ArrowLeft size={14} /> Back to members
      </Button>

      <Card className="overflow-hidden">
        <div className="bg-gradient-to-r from-primary/15 via-primary/5 to-transparent p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
          <Avatar className="w-16 h-16 ring-4 ring-card shrink-0">
            <AvatarFallback className="text-xl bg-primary text-primary-foreground font-semibold">{p.initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-foreground">{p.name}</h1>
              <Badge variant="outline" className="text-xs">{p.role}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">{p.team}{p.subteams?.length ? ` · ${p.subteams.join(", ")}` : ""}</p>
          </div>
          <StatusBadge status={p.status} />
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Details</CardTitle></CardHeader>
          <CardContent className="space-y-2.5">
            {details.map(d => (
              <div key={d.label} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-xs text-muted-foreground">{d.label}</span>
                <span className="text-right text-foreground break-all">{d.value}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Today&rsquo;s Schedule</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            {todayRoutine.length === 0 ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-muted/60 text-xs text-muted-foreground">
                <Clock size={13} className="shrink-0" /> No classes or exams today.
              </div>
            ) : todayRoutine.map((slot: any, i: number) => (
              <div key={`${slot.startTime}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground truncate">{slot.course}</p>
                  {slot.room && <p className="text-[10px] text-muted-foreground/80">Room {slot.room}</p>}
                </div>
                <Badge variant={slot.isExam ? "destructive" : "secondary"} className="font-mono text-[10px] shrink-0">
                  {slot.startTime}&ndash;{slot.endTime}
                </Badge>
              </div>
            ))}
            {examRoutine.length > 0 && (
              <p className="text-[10px] text-muted-foreground pt-1">
                {examRoutine.length} exam slot{examRoutine.length === 1 ? "" : "s"} published this trimester
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Skill Sets</CardTitle>
            <p className="text-[11px] text-muted-foreground mt-0.5">Only manager-approved skills appear here. Pending requests stay hidden until approved in Manage Members.</p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {(p.skillDetails || []).length === 0
              ? <span className="text-xs text-muted-foreground">No approved skills yet</span>
              : (p.skillDetails || []).map((s: any) => (
                <Badge key={s.name} variant="secondary" className="text-xs gap-1">
                  {s.name}<span className="text-muted-foreground font-normal">· {s.category}</span>
                </Badge>
              ))}
          </CardContent>
        </Card>
      </div>

      {p.canViewRoutine && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <CalendarRange size={14} className="text-muted-foreground" /> Detailed Routine
            </CardTitle>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Weekly class schedule. Restricted to this member&rsquo;s subteam manager, team lead and organization owner.
            </p>
          </CardHeader>
          <CardContent>
            {routineByDay.length === 0 ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-muted/60 text-xs text-muted-foreground">
                <Clock size={13} className="shrink-0" /> No routine uploaded yet.
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[11px] font-mono text-muted-foreground">
                  {routine.length} class{routine.length !== 1 ? "es" : ""} · {routineByDay.length} active day{routineByDay.length !== 1 ? "s" : ""}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {routineByDay.map(({ day, slots }) => (
                    <div key={day} className="rounded-xl border border-border bg-card/60 p-3 space-y-2">
                      <div className="flex items-center justify-between pb-1.5 border-b border-border/50">
                        <Badge variant="outline" className="font-semibold text-xs px-2.5 py-0.5">{day}</Badge>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {slots.length} class{slots.length !== 1 ? "es" : ""}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {slots.map((slot, i) => (
                          <div key={`${day}-${slot.startTime}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5">
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-foreground truncate">{slot.course}</p>
                              {slot.room && <p className="text-[10px] text-muted-foreground/80">Room {slot.room}</p>}
                            </div>
                            <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                              {slot.startTime}&ndash;{slot.endTime}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
