import { useState } from "react"
import { firstName } from "@/lib/format"
import { format12Hour, getTodayDayOfWeek } from "@/lib/time"
import { BadgeVariant, DayOfWeek } from "@/types/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { heatmapApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"
import { cn } from "@/lib/utils"
import { Lock, RefreshCw } from "lucide-react"

export function heatBadgeVariant(ratio: number): BadgeVariant {
  if (ratio >= 0.75) return "success"
  if (ratio >= 0.5) return "warning"
  return "destructive"
}

export interface MemberHeatRow {
  id: string; name: string; initials: string; team: string; subteams: string[]
  routined: boolean; grid: number[]
}

export const HEAT_GREEN = "bg-success/25 border-success/60"

export const HEAT_RED = "bg-[oklch(0.645_0.246_16.439)]/25 border-[oklch(0.645_0.246_16.439)]/60"

export function heatCellTint(pct: number, routined: number) {
  if (routined === 0) return ""
  return pct >= 50 ? HEAT_GREEN : HEAT_RED
}

// Name tags get smaller as more members are listed in one cell

export function heatNameSize(count: number) {
  if (count <= 2) return "text-xs px-1.5 py-0.5"
  if (count <= 4) return "text-[11px] px-1 py-0.5"
  if (count <= 6) return "text-[10px] px-1 py-px"
  return "text-[9px] px-1 py-px"
}

export function HeatTile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className={cn("mt-1.5 text-2xl font-bold font-mono", tone)}>{value}</p>
        <p className="text-xs text-muted-foreground mt-1">{sub}</p>
      </CardContent>
    </Card>
  )
}

export function HeatmapPage() {
  const user = useUser()
  const [teamPick, setTeamPick] = useState<string | undefined>(undefined)
  const todayName = getTodayDayOfWeek()
  const [dayPick, setDayPick] = useState<DayOfWeek>(todayName)

  const params: Record<string, string> = {}
  if (teamPick !== undefined) params.team = teamPick
  const query = useCachedQuery(`heatmap:members:${JSON.stringify(params)}`, () => heatmapApi.getMemberHeatmap(params))
  const data: any = query.data

  if (query.loading) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Availability Heatmap</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Who is free at each hour, by subteam.</p>
        </div>
        <Card><CardContent className="py-20 text-center">
          <RefreshCw size={28} className="mx-auto mb-3 text-muted-foreground/30 animate-spin" />
          <p className="text-sm text-muted-foreground">Computing member availability...</p>
        </CardContent></Card>
      </div>
    )
  }
  if (!data) {
    return (
      <Card><CardContent className="py-16 text-center">
        <p className="text-sm font-medium text-foreground">Could not load availability</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => query.refresh()}>Try again</Button>
      </CardContent></Card>
    )
  }

  const dayList: string[] = data.days
  const hours: string[] = data.hours
  const nH = hours.length
  const members: MemberHeatRow[] = data.members || []
  const summary = data.summary
  const teamOptions: { id: string; name: string; subteams: { id: string; name: string }[] }[] = data.teams || []
  const focusTeamId: string | null = data.scope?.teamId ?? null
  const currentTeamId = teamPick ?? focusTeamId ?? teamOptions[0]?.id ?? ""
  const columns = teamOptions
    .filter(t => t.id === currentTeamId)
    .flatMap(t => t.subteams.map(st => ({
      key: st.id,
      label: st.name,
      team: t.name,
      members: members.filter(m => m.team === t.name && m.subteams.includes(st.name)),
    })))

  const dayIdx = Math.max(0, dayList.indexOf(dayPick))
  const cellIdx = (hour: string) => dayIdx * nH + hours.indexOf(hour)

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Availability Heatmap</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Who is free at each hour, by subteam. Hours from 8 AM to 8 PM (Dhaka time).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.canViewAll ? (
            <Select value={currentTeamId} onValueChange={v => setTeamPick(v)}>
              <SelectTrigger className="w-44 h-8 text-xs"><SelectValue placeholder="Team" /></SelectTrigger>
              <SelectContent>
                {teamOptions.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : (
            <Badge variant="outline" className="h-8 px-3 gap-1.5 text-xs"><Lock size={11} /> {user.team || "Your team"}</Badge>
          )}
          <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => query.refresh()}>
            <RefreshCw size={13} /> Refresh
          </Button>
        </div>
      </div>

      {/* Statistical summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <HeatTile label="Members in view" value={String(summary.members)} sub={`${summary.routined} with routine · ${summary.missingRoutine} missing`} tone="text-foreground" />
        <HeatTile label="Free member-hours" value={String(summary.available)} sub={`of ${summary.totalCells} across the week`} tone="text-primary" />
        <HeatTile label="Average availability" value={`${summary.avgPct}%`} sub="share of member-hours free" tone={summary.avgPct >= 60 ? "text-success" : summary.avgPct >= 40 ? "text-warning" : "text-destructive"} />
        <HeatTile
          label="Best slot"
          value={summary.bestSlot ? `${summary.bestSlot.day} ${format12Hour(summary.bestSlot.hour)}` : "—"}
          sub={summary.bestSlot ? `${summary.bestSlot.pct}% of routined members free` : "No routines uploaded yet"}
          tone="text-success"
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm">{dayPick} · availability by subteam</CardTitle>
              <CardDescription className="text-xs">Each cell shows how many members are free for the full hour, and their first names.</CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {dayList.map(d => (
                <Button key={d} size="sm" variant={dayPick === d ? "default" : "outline"} className="h-7 text-xs px-2.5" onClick={() => setDayPick(d as DayOfWeek)}>
                  {d}
                  {d === todayName && <span className="ml-1 text-[9px] uppercase opacity-80">today</span>}
                </Button>
              ))}
              {dayPick !== todayName && (
                <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => setDayPick(todayName)}>
                  Today
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className={cn("h-3 w-3 rounded-sm border", HEAT_GREEN)} />
                Available (half or more free)
              </span>
              <span className="flex items-center gap-1.5">
                <span className={cn("h-3 w-3 rounded-sm border", HEAT_RED)} />
                Unavailable
              </span>
              <span className="text-[11px] text-muted-foreground/70">No routine = not counted</span>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {members.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No members in this scope yet.</p>
          ) : columns.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No subteams in this scope yet.</p>
          ) : (
            <div className="max-h-[35.2rem] overflow-auto rounded-lg border border-border">
              <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
                <thead className="sticky top-0 z-20">
                  <tr>
                    <th className="sticky left-0 top-0 z-30 w-20 border-b border-r border-border bg-card px-3 py-2 text-left text-xs font-semibold text-muted-foreground">Time</th>
                    {columns.map(c => (
                      <th key={c.key} className="sticky top-0 z-20 w-28 min-w-28 border-b border-border bg-card px-2 py-2 text-center">
                        <div className="truncate text-xs font-semibold text-foreground">{c.label}</div>
                        <div className="truncate text-[10px] font-normal text-muted-foreground">{c.team} · {c.members.length}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {hours.map(h => (
                    <tr key={h}>
                      <td className="sticky left-0 z-10 w-20 whitespace-nowrap border-b border-r border-border bg-card px-3 py-2 align-top font-mono text-xs text-muted-foreground">{format12Hour(h)}</td>
                      {columns.map(c => {
                        const idx = cellIdx(h)
                        const routined = c.members.filter(m => m.routined).length
                        const free = c.members.filter(m => m.routined && m.grid[idx] === 1)
                        const pct = routined > 0 ? Math.round((free.length / routined) * 100) : 0
                        return (
                          <td key={c.key} className="w-28 min-w-28 border-b border-border p-1.5 text-center align-top">
                            <div className={cn("h-full rounded-md border px-1 py-1.5", heatCellTint(pct, routined))}>
                            <div className="font-mono text-xs font-semibold text-foreground">
                              {free.length} <span className="font-normal text-muted-foreground">/ {routined}</span>
                            </div>
                            {free.length > 0 ? (
                              <div className="mt-1 flex flex-wrap justify-center gap-1">
                                {free.map(m => (
                                  <span key={m.id} title={m.name} className={cn("rounded border border-border bg-card/80 leading-tight text-foreground", heatNameSize(free.length))}>
                                    {firstName(m.name)}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-1 text-[10px] text-muted-foreground">—</p>
                            )}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        </CardContent>
      </Card>
    </div>
  )
}
