import { DAYS } from "@/lib/constants"
import { ClassSlot } from "@/types/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { routinesApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUserCtx } from "@/lib/user-context"
import { AlertCircle, CheckCircle2, Clock, RefreshCw, Upload } from "lucide-react"

export function RoutineTab({ onUploadRoutine }: { onUploadRoutine: () => void }) {
  const { user } = useUserCtx()
  const routineQuery = useCachedQuery("routine:mine", () => routinesApi.getMyRoutine())
  const schedule: ClassSlot[] = Array.isArray(routineQuery.data) ? routineQuery.data : []
  const loading = routineQuery.loading
  const fetchSchedule = () => routineQuery.refresh()

  const labCount = schedule.filter(s => s.course.toLowerCase().includes("lab") || s.course.toLowerCase().includes("laboratory")).length
  const theoryCount = schedule.length - labCount

  // Group by day according to DAYS order
  const groupedByDay = DAYS.map(day => ({
    day,
    slots: schedule.filter(s => s.day === day),
  })).filter(g => g.slots.length > 0)

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-base">
            {user.role === "member" ? "My Class Schedule" : "Routine Management"}
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            {user.role === "member"
              ? "Your current semester class schedule loaded from the database. Upload a new UCAM XLSX to update anytime."
              : "Members must upload their class schedule each semester before the deadline."
            }
          </CardDescription>
        </div>
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={fetchSchedule} disabled={loading}>
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
        </Button>
      </CardHeader>

      <CardContent className="space-y-5">
        {loading ? (
          <div className="py-12 text-center">
            <RefreshCw size={24} className="mx-auto mb-2 text-muted-foreground animate-spin" />
            <p className="text-xs text-muted-foreground">Loading your class schedule from database...</p>
          </div>
        ) : schedule.length > 0 ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-success/10 border border-success/20">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-success/20 text-success">
                  <CheckCircle2 size={18} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Routine Synced Active</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {schedule.length} total class slots · {theoryCount} theory · {labCount} lab{labCount !== 1 ? "s" : ""}
                  </p>
                </div>
              </div>
              <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={onUploadRoutine}>
                <Upload size={12} /> Update Routine
              </Button>
            </div>

            {/* Daily schedule breakdown */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Class Schedule by Day ({groupedByDay.length} Active Days)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {groupedByDay.map(({ day, slots }) => (
                  <div key={day} className="p-3 rounded-xl border border-border bg-card/60 space-y-2.5">
                    <div className="flex items-center justify-between pb-1.5 border-b border-border/50">
                      <Badge variant="outline" className="font-semibold text-xs px-2.5 py-0.5">
                        {day}
                      </Badge>
                      <span className="text-[11px] font-mono text-muted-foreground">
                        {slots.length} class{slots.length !== 1 ? "es" : ""}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {slots.map((slot, i) => (
                        <div key={i} className="flex items-start justify-between gap-2 p-2 rounded-lg bg-muted/60 text-xs">
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <p className="font-medium text-foreground truncate">{slot.course}</p>
                            {slot.room && (
                              <p className="text-[11px] text-muted-foreground/80 flex items-center gap-1">
                                <span>Room:</span> {slot.room}
                              </p>
                            )}
                          </div>
                          <Badge variant="secondary" className="font-mono text-[10px] shrink-0">
                            {slot.startTime}–{slot.endTime}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 space-y-2">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle size={16} />
              <p className="text-sm font-semibold">No Routine Uploaded Yet</p>
            </div>
            <p className="text-xs text-muted-foreground">
              You have not uploaded a class routine for this semester. Upload your UIU UCAM XLSX routine below to calculate your real-time availability.
            </p>
          </div>
        )}

        {/* Upload box */}
        <div
          className="rounded-xl border-2 border-dashed border-border bg-muted/30 p-6 text-center cursor-pointer hover:bg-muted/50 transition-colors"
          onClick={onUploadRoutine}
        >
          <Upload size={24} className="mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">Upload or Update UCAM XLSX</p>
          <p className="text-xs text-muted-foreground mt-0.5">Drag and drop your spreadsheet or click to browse</p>
          <Button variant="outline" size="sm" className="mt-3 text-xs" onClick={e => { e.stopPropagation(); onUploadRoutine() }}>
            Browse File
          </Button>
        </div>

        <div className="p-3 rounded-lg bg-muted flex items-start gap-2.5">
          <Clock size={14} className="text-muted-foreground shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-medium text-foreground">Automatic Routine Parser</p>
            <p className="text-muted-foreground mt-0.5">
              Supports UIU UCAM RptStudentClassRoutine.xlsx spreadsheets with Saturday, Sunday, Monday, Tuesday, Wednesday, and Thursday class schedules.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
