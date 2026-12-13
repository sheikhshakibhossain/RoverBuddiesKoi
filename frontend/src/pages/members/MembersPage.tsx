import { useState, useEffect, useMemo } from "react"
import { MemberAvatar, StatusBadge } from "@/components/common/StatusBadge"
import { MemberDialog } from "@/components/member/MemberDialog"
import { enrichMemberWithLiveStatus } from "@/lib/availability"
import { DAYS } from "@/lib/constants"
import { format12Hour } from "@/lib/time"
import { AvailStatus, Member } from "@/types/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { membersApi, skillsApi, teamsApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"
import { Calendar, Filter, MessageCircle, Search, Users } from "lucide-react"
import { whatsappLink } from "@/lib/whatsapp"

export function MembersPage() {
  const user = useUser()
  const isOwner = user.role === "org-owner" || user.role === "dev"
  const teamsQuery = useCachedQuery("teams", () => teamsApi.getTeams())
  const metaQuery = useCachedQuery("org:meta", () => teamsApi.getOrgMeta())
  const skillsQuery = useCachedQuery("skills:catalog", () => skillsApi.getSkillsCatalog())
  const teams: any[] = Array.isArray(teamsQuery.data) ? teamsQuery.data : []
  const skillNames: string[] = (skillsQuery.data?.catalog || []).map((s: any) => s.name)

  const hasSubteam = !isOwner && !!user.subteam
  const [view, setView] = useState<"subteam" | "team">(hasSubteam ? "subteam" : "team")
  const [teamPick, setTeamPick] = useState("all")
  const [subPick, setSubPick] = useState("all")
  const [status, setStatus] = useState<AvailStatus | "all">("all")
  const [skill, setSkill] = useState("all")
  const [day, setDay] = useState("all")
  const [time, setTime] = useState("all")
  const [search, setSearch] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [liveTick, setLiveTick] = useState(0)

  const ownTeam = teams.find(t => t.name === user.team)
  const ownSubteamId = ownTeam?.subteams?.find((st: any) => st.name === user.subteam)?.id
  const teamForSubs = isOwner ? (teams.find(t => t.id === teamPick) ?? null) : ownTeam
  const subOptions: { id: string; name: string }[] = teamForSubs?.subteams ?? []

  const filters: Record<string, string> = {}
  if (isOwner && teamPick !== "all") filters.team = teams.find(t => t.id === teamPick)?.name ?? ""
  if (view === "subteam" && ownSubteamId) filters.subteamId = ownSubteamId
  else if (view === "team" && subPick !== "all") filters.subteamId = subPick
  if (status !== "all") filters.status = status
  if (skill !== "all") filters.skill = skill
  if (day !== "all") filters.day = day
  if (time !== "all") filters.time = time
  if (search.trim()) filters.search = search.trim()

  const membersQuery = useCachedQuery(`members:${JSON.stringify(filters)}`, () => membersApi.getMembers(filters))
  useEffect(() => {
    const timer = setInterval(() => setLiveTick(t => t + 1), 15000)
    return () => clearInterval(timer)
  }, [])
  const members = useMemo<Member[]>(
    () => (Array.isArray(membersQuery.data) ? membersQuery.data : []).map((m: Member) => enrichMemberWithLiveStatus(m)),
    [membersQuery.data, liveTick]
  )
  const selected = members.find(m => m.id === selectedId) ?? null

  const reset = () => { setStatus("all"); setSkill("all"); setDay("all"); setTime("all"); setSearch(""); setSubPick("all") }
  const dirty = status !== "all" || skill !== "all" || day !== "all" || time !== "all" || search.trim() !== "" || subPick !== "all"
  const freeCount = members.filter(m => m.status === "free").length

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {view === "subteam" && ownSubteamId ? `${user.subteam} Members` : isOwner && teamPick !== "all" ? `${teams.find(t => t.id === teamPick)?.name} Members` : `${user.team || "Team"} Members`}
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {membersQuery.loading ? "Loading members..." : `${members.length} members · ${freeCount} free right now`}
          </p>
        </div>
        <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border self-start">
          {hasSubteam && (
            <Button size="sm" variant={view === "subteam" ? "default" : "ghost"} className="h-7 text-xs px-3" onClick={() => setView("subteam")}>
              My subteam
            </Button>
          )}
          <Button size="sm" variant={view === "team" ? "default" : "ghost"} className="h-7 text-xs px-3" onClick={() => setView("team")}>
            Whole team
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-44">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search by name…" value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-8 text-xs" />
            </div>
            {isOwner && (
              <Select value={teamPick} onValueChange={v => { setTeamPick(v); setSubPick("all") }}>
                <SelectTrigger className="w-40 h-8 text-xs"><SelectValue placeholder="Team" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All teams</SelectItem>
                  {teams.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {view === "team" && subOptions.length > 0 && (
              <Select value={subPick} onValueChange={setSubPick}>
                <SelectTrigger className="w-40 h-8 text-xs"><SelectValue placeholder="Subteam" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All subteams</SelectItem>
                  {subOptions.map(st => <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Select value={status} onValueChange={v => setStatus(v as AvailStatus | "all")}>
              <SelectTrigger className="w-36 h-8 text-xs"><SelectValue placeholder="Availability" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any status</SelectItem>
                <SelectItem value="free">Free now</SelectItem>
                <SelectItem value="in-class">In class</SelectItem>
                <SelectItem value="soon">Class soon</SelectItem>
                <SelectItem value="missing">No routine</SelectItem>
              </SelectContent>
            </Select>
            <Select value={skill} onValueChange={setSkill}>
              <SelectTrigger className="w-36 h-8 text-xs"><SelectValue placeholder="Skill" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any skill</SelectItem>
                {skillNames.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
            <span className="text-xs text-muted-foreground flex items-center gap-1.5"><Calendar size={12} /> Free at</span>
            <Select value={day} onValueChange={setDay}>
              <SelectTrigger className="w-28 h-8 text-xs"><SelectValue placeholder="Day" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any day</SelectItem>
                {DAYS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={time} onValueChange={setTime}>
              <SelectTrigger className="w-28 h-8 text-xs"><SelectValue placeholder="Time" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any time</SelectItem>
                {["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"].map(h => <SelectItem key={h} value={h}>{format12Hour(h)}</SelectItem>)}
              </SelectContent>
            </Select>
            {dirty && (
              <Button variant="ghost" size="sm" onClick={reset} className="gap-1.5 text-muted-foreground ml-auto h-8">
                <Filter size={13} /> Clear filters
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        {membersQuery.loading && members.length === 0 ? (
          <CardContent className="py-16 text-center text-sm text-muted-foreground animate-pulse">Loading members...</CardContent>
        ) : members.length === 0 ? (
          <CardContent className="py-16 text-center">
            <Users size={32} className="mx-auto mb-3 text-muted-foreground/30" />
            <p className="text-sm font-medium text-foreground">No members match these filters</p>
            <p className="text-xs text-muted-foreground mt-1">Try clearing the filters.</p>
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Member</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Team / Subteam</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Skills</TableHead>
                <TableHead className="w-12 text-right pr-4">Chat</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map(m => (
                <TableRow key={m.id} className="cursor-pointer" onClick={() => setSelectedId(m.id)}>
                  <TableCell className="pl-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <MemberAvatar member={m} />
                      <div>
                        <p className="text-sm font-semibold text-foreground leading-none">{m.name}</p>
                        {m.email && <p className="text-[10px] text-muted-foreground/80 mt-0.5 truncate max-w-40">{m.email}</p>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={m.role === "Member" ? "secondary" : m.role === "Organization Owner" ? "default" : "outline"} className="text-[11px] whitespace-nowrap">
                      {m.role}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <p className="text-xs text-foreground whitespace-nowrap truncate max-w-44">
                      {m.team}{m.subteams.length > 0 ? ` · ${m.subteams.join(", ")}` : ""}
                    </p>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{m.batch}</TableCell>
                  <TableCell>
                    <StatusBadge status={m.status} />
                    {m.remainingMin !== undefined && m.status === "in-class" && (
                      <p className="text-[10px] text-muted-foreground font-mono mt-1">Free in ~{m.remainingMin}m</p>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1 flex-wrap">
                      {m.skills.slice(0, 2).map(s => <Badge key={s} variant="secondary" className="text-[10px]">{s}</Badge>)}
                      {m.skills.length > 2 && <Badge variant="outline" className="text-[10px]">+{m.skills.length - 2}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-right pr-4" onClick={e => e.stopPropagation()}>
                    {m.whatsapp && (
                      <Button variant="ghost" size="icon" className="w-8 h-8 rounded-full text-success hover:text-success hover:bg-success/10" asChild>
                        <a href={`${whatsappLink(m.whatsapp)}`} target="_blank" rel="noreferrer" title="Chat on WhatsApp">
                          <MessageCircle size={14} />
                        </a>
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <MemberDialog member={selected} open={!!selected} onOpenChange={o => !o && setSelectedId(null)} />
    </div>
  )
}
