import { useContext } from "react"
import { enrichMemberWithLiveStatus } from "@/lib/availability"
import { fetchProjectsAndTasks } from "@/lib/projects"
import { formatDateDisplay } from "@/lib/date"
import { getTodayDayOfWeek } from "@/lib/time"
import { Member } from "@/types/app"
import { MemberAvatar, StatusBadge } from "@/components/common/StatusBadge"
import { ProfileNavContext } from "@/components/member/ProfileNavContext"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { useCachedQuery } from "@/lib/query-cache"
import { Clock, MessageCircle, User } from "lucide-react"
import { whatsappLink } from "@/lib/whatsapp"

export function MemberDialog({ member, open, onOpenChange }: {
  member: Member | null; open: boolean; onOpenChange: (o: boolean) => void
}) {
  const openProfile = useContext(ProfileNavContext)
  const projectsQuery = useCachedQuery(open ? "projects" : null, fetchProjectsAndTasks)
  if (!member) return null

  const live = enrichMemberWithLiveStatus(member)
  const todayDay = getTodayDayOfWeek()
  const todaySlots = live.schedule.filter(s => s.day === todayDay)
  const projects: any[] = projectsQuery.data?.p || []
  const currentTasks: any[] = (projectsQuery.data?.t || []).filter((t: any) =>
    (t.assigneeIds?.includes(member.id) || t.assigneeId === member.id) && t.status !== "Completed"
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <MemberAvatar member={live} size="lg" />
            <div>
              <p>{live.name}</p>
              <p className="text-xs font-normal text-muted-foreground mt-0.5">
                {live.role} · {live.team}{live.subteams.length > 0 ? ` · ${live.subteams.join(", ")}` : ""}
              </p>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {([
              { label: "Status", node: <StatusBadge status={live.status} /> },
              { label: "Batch", node: <span className="text-sm font-mono text-foreground">{live.batch}</span> },
              { label: "Next", node: <span className="text-xs font-mono text-foreground">{live.nextChange}</span> },
            ] as { label: string; node: React.ReactNode }[]).map(r => (
              <div key={r.label} className="p-2.5 rounded-lg bg-muted">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">{r.label}</p>
                {r.node}
              </div>
            ))}
          </div>

          {live.status === "in-class" && live.remainingMin !== undefined && (
            <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20">
              <Clock size={14} className="text-destructive shrink-0" />
              <div className="flex-1">
                <p className="text-xs font-medium text-foreground">In {live.currentClass}</p>
                <Progress value={((90 - live.remainingMin) / 90) * 100} className="h-1 mt-1.5 bg-destructive/20" indicatorClassName="bg-destructive" />
              </div>
              <span className="text-xs font-mono text-destructive">{live.remainingMin}m left</span>
            </div>
          )}

          {/* Current tasks only (past work is not shown here) */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Current Tasks ({currentTasks.length})</p>
            {projectsQuery.loading ? (
              <div className="p-3 rounded-lg bg-muted text-xs text-muted-foreground animate-pulse">Loading tasks...</div>
            ) : currentTasks.length === 0 ? (
              <div className="p-3 rounded-lg bg-muted/60 text-xs text-muted-foreground">No current tasks.</div>
            ) : (
              <div className="space-y-2">
                {currentTasks.map((t: any) => {
                  const proj = projects.find(p => p.id === t.projectId)
                  return (
                    <div key={t.id} className="p-3 rounded-xl bg-muted border border-border space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: proj?.color || "#6366f1" }} />
                          <p className="text-xs font-semibold text-foreground truncate">{t.title}</p>
                        </div>
                        <Badge variant={t.status === "In Progress" ? "warning" : "secondary"} className="text-[10px]">{t.status}</Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {proj?.name || "Rover Control System"} · Priority: <span className="font-medium text-foreground">{t.priority}</span>{t.due ? ` · Due ${formatDateDisplay(t.due)}` : ""}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Today&#39;s Work List ({todayDay})</p>
            <p className="text-[11px] text-muted-foreground mb-2">Current day&rsquo;s classes &mdash; visible to every member.</p>
            {todaySlots.length === 0 ? (
              <div className="p-2.5 rounded-lg bg-muted/60 text-xs text-muted-foreground">
                {member.schedule.length === 0 ? "No routine uploaded yet" : `No classes on ${todayDay}`}
              </div>
            ) : (
              <div className="space-y-1.5">
                {todaySlots.map((s, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-muted">
                    <span className="text-[10px] font-mono text-muted-foreground w-24 shrink-0">{s.startTime}–{s.endTime}</span>
                    <span className="text-xs font-medium text-foreground flex-1">{s.course}</span>
                    {s.room && <span className="text-[10px] text-muted-foreground">{s.room}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Approved Skills</p>
            <div className="flex flex-wrap gap-1.5">
              {member.skills.length === 0
                ? <span className="text-xs text-muted-foreground">No approved skills yet</span>
                : member.skills.map(s => <Badge key={s} variant="secondary">{s}</Badge>)}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {member.whatsapp && (
            <Button variant="outline" className="gap-1.5" asChild>
              <a href={`${whatsappLink(member.whatsapp)}`} target="_blank" rel="noreferrer">
                <MessageCircle size={14} /> WhatsApp
              </a>
            </Button>
          )}
          <Button className="gap-1.5" onClick={() => { onOpenChange(false); openProfile(member.id) }}>
            <User size={14} /> View Profile
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
