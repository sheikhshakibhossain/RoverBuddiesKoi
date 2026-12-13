import { useState, useContext, useEffect, useRef, Fragment } from "react"
import { MemberAvatar } from "@/components/common/StatusBadge"
import { AssignMemberDialog } from "@/components/member/AssignMemberDialog"
import { MemberDialog } from "@/components/member/MemberDialog"
import { ProfileNavContext } from "@/components/member/ProfileNavContext"
import PendingMemberDetails from "@/pages/members/PendingMemberDetails"
import { TaskModal } from "@/components/tasks/TaskModal"
import { enrichMemberWithLiveStatus } from "@/lib/availability"
import { fetchProjectsAndTasks } from "@/lib/projects"
import { canAssignMemberTo } from "@/lib/roles"
import { Member } from "@/types/app"
import { KanbanProject, KanbanTask } from "@/types/kanban"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { membersApi, projectsApi, skillsApi, teamsApi } from "@/lib/api"
import { invalidateAll, useCachedQuery } from "@/lib/query-cache"
import { useUser } from "@/lib/user-context"
import { AlertCircle, Check, CheckCircle2, ChevronDown, Filter, Loader2, Pencil, Plus, Search, Sparkles, X } from "lucide-react"

export function ManageMembersPage() {
  const user = useUser()
  const skillRequestsRef = useRef<HTMLDivElement | null>(null)
  const [showSkillRequests, setShowSkillRequests] = useState(false)
  const [showMemberRequests, setShowMemberRequests] = useState(false)
  const [expandedApproval, setExpandedApproval] = useState<string | null>(null)
  const [expandedSkillMembers, setExpandedSkillMembers] = useState<Set<string>>(new Set())

  // When the Skill Requests button is clicked, reveal the queue and scroll to it
  useEffect(() => {
    if (!showSkillRequests) return
    const t = setTimeout(() => skillRequestsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50)
    return () => clearTimeout(t)
  }, [showSkillRequests])
  const membersQuery = useCachedQuery("members:manage", () => membersApi.getMembers())
  const pendingQuery = useCachedQuery("manage:pending-skills", async () => (await skillsApi.getPendingSkills()) || [])
  const approvalsQuery = useCachedQuery("manage:pending-approvals", async () => (await membersApi.getPendingApprovals?.()) || [])
  const pendingApprovals: any[] = Array.isArray(approvalsQuery.data) ? approvalsQuery.data : []
  const worksQuery = useCachedQuery("projects", fetchProjectsAndTasks)
  const optionsQuery = useCachedQuery("assign-options", () => projectsApi.getAssignOptions())
  const teamsQuery = useCachedQuery("teams", () => teamsApi.getTeams())
  const openProfile = useContext(ProfileNavContext)

  const [expanded, setExpanded] = useState<string | null>(null)
  const [selected, setSelected] = useState<Member | null>(null)
  const [assignTo, setAssignTo] = useState<Member | null>(null)
  const [editing, setEditing] = useState<Member | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [teamPick, setTeamPick] = useState("all")
  const [subPick, setSubPick] = useState("all")

  const membersLoading = membersQuery.loading
  const members: Member[] = (Array.isArray(membersQuery.data) ? membersQuery.data : [])
    .filter((m: any) => m.approvalStatus !== "PENDING")
    .map((m: any) => enrichMemberWithLiveStatus(m))
  const pending: any[] = Array.isArray(pendingQuery.data) ? pendingQuery.data : []
  const projects: any[] = worksQuery.data?.p || []
  const tasks: any[] = worksQuery.data?.t || []
  const assignOptions = optionsQuery.data ?? { members: [], subteams: [] }
  const teams: any[] = Array.isArray(teamsQuery.data) ? teamsQuery.data : []

  // Search + team/subteam filtering (client-side, on the already-scoped list)
  const selectedTeam = teams.find(t => t.id === teamPick) ?? null
  const subOptions: { id: string; name: string }[] = selectedTeam
    ? (selectedTeam.subteams ?? [])
    : teams.flatMap(t => (t.subteams ?? []).map((st: any) => ({ id: st.id, name: st.name })))
  const dirty = search.trim() !== "" || teamPick !== "all" || subPick !== "all"
  const filtered = members.filter(m => {
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      if (!m.name.toLowerCase().includes(q) && !(m.email && m.email.toLowerCase().includes(q))) return false
    }
    if (selectedTeam && m.team !== selectedTeam.name) return false
    if (subPick !== "all") {
      const st = subOptions.find((s: any) => s.id === subPick)
      if (!st || !m.subteams.includes(st.name)) return false
    }
    return true
  })

  const run = async (id: string, action: () => Promise<any>) => {
    setBusy(id); setError(null)
    try { await action() } catch (e: any) { setError(e?.message || "Something went wrong.") } finally { setBusy(null) }
  }

  // Approve/reject a skill request. The backend only returns these for members the
  // current manager can manage, and only APPROVED skills are shown on a member profile.
  const decideSkill = (id: string, action: "approve" | "reject") => run(id, async () => {
    if (action === "approve") await skillsApi.approveSkill(id)
    else await skillsApi.rejectSkill(id)
    pendingQuery.refresh()
    // Revalidate so the approved skill appears on the member's profile and in the catalog
    invalidateAll()
  })

  const decideApproval = (id: string, action: "approve" | "reject") => run(id, async () => {
    if (action === "approve") await membersApi.approveMember(id)
    else await membersApi.rejectMember(id)
    setExpandedApproval(null)
    approvalsQuery.refresh()
    invalidateAll()
  })

  const approveAllSkills = (ids: string[]) => run(ids.join(","), async () => {
    await Promise.all(ids.map(id => skillsApi.approveSkill(id)))
    pendingQuery.refresh()
    invalidateAll()
  })

  const saveAssignedTask = async (t: KanbanTask) => {
    const projectId = t.projectId || projects[0]?.id
    if (!projectId) return
    await projectsApi.createTask(projectId, {
      title: t.title, description: t.description, status: t.status, priority: t.priority,
      due: t.due, tags: t.tags,
      assigneeIds: t.assigneeIds ?? [],
      assignedSubteamIds: t.assignedSubteamIds ?? [],
      subteamId: t.subteamId ?? null,
    })
    setAssignTo(null)
  }

  // Inline "New project" from the task modal (owners and team managers only)
  const createProjectInline = async (name: string): Promise<KanbanProject | null> => {
    if (user.role === "subteam-manager" || user.role === "member") return null
    try {
      const created = await projectsApi.createProject({ name })
      if (!created?.id) return null
      worksQuery.refresh()
      return {
        id: created.id,
        name: created.name,
        description: created.description ?? "",
        color: created.color ?? "#6366f1",
        createdAt: created.createdAt ?? new Date().toISOString(),
      }
    } catch {
      return null
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Manage Members</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {user.role === "org-owner" && "Every member in the organization."}
            {user.role === "team-manager" && "Members of your team."}
            {user.role === "subteam-manager" && "Members of your subteam. You can see your team, but only manage your subteam."}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 relative"
            onClick={() => setShowMemberRequests(s => !s)}
            aria-expanded={showMemberRequests}
          >
              <CheckCircle2 size={14} className="text-primary" />
              Member Requests
              <span
                className="min-w-5 h-5 px-1 rounded-full bg-warning text-warning-foreground text-[11px] font-bold font-mono flex items-center justify-center"
                aria-label={`${pendingApprovals.length} pending member requests`}
              >
                {pendingApprovals.length}
              </span>
              <ChevronDown size={13} className={`transition-transform ${showMemberRequests ? "rotate-180" : ""}`} />
            </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 relative"
            onClick={() => setShowSkillRequests(s => !s)}
            aria-expanded={showSkillRequests}
          >
            <Sparkles size={14} className="text-warning" />
            Skill Requests
            {pending.length > 0 && (
              <span
                className="min-w-5 h-5 px-1 rounded-full bg-warning text-warning-foreground text-[11px] font-bold font-mono flex items-center justify-center"
                aria-label={`${pending.length} pending skill requests`}
              >
                {pending.length}
              </span>
            )}
            <ChevronDown size={13} className={`transition-transform ${showSkillRequests ? "rotate-180" : ""}`} />
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 flex items-center gap-2 text-xs text-destructive">
          <AlertCircle size={14} className="shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} className="p-1 rounded-md hover:bg-destructive/10"><X size={12} /></button>
        </div>
      )}

      {/* Member Approvals */}
      {showMemberRequests && (
      <div className="scroll-mt-20">
      <Card className="overflow-hidden border-primary/30">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <CheckCircle2 size={15} className="text-primary" /> Member Requests
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                New members awaiting approval. Approve to grant dashboard access.
              </CardDescription>
            </div>
            <Badge variant="warning" className="font-mono">{pendingApprovals.length} pending</Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {pendingApprovals.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No pending member requests in your scope.</p>
          ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-9 pl-1"><span className="sr-only">Details</span></TableHead>
                <TableHead>Member</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Team / Subteam</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pendingApprovals.map(a => {
                const isOpen = expandedApproval === a.id
                return (
                  <Fragment key={a.id}>
                    <TableRow>
                      <TableCell className="pl-1">
                        <button
                          type="button"
                          onClick={() => setExpandedApproval(isOpen ? null : a.id)}
                          aria-expanded={isOpen}
                          aria-label={`${isOpen ? "Hide" : "View"} details for ${a.name}`}
                          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        >
                          <ChevronDown size={14} className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
                        </button>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <MemberAvatar member={{ id: a.id, name: a.name, initials: a.initials || a.name.slice(0,2).toUpperCase() } as Member} />
                          <div>
                            <p className="text-sm font-semibold text-foreground leading-none">{a.name}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{a.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell><Badge variant="outline" className="text-[11px]">{a.roleLabel || a.role}</Badge></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{a.team} / {a.subteam}</TableCell>
                      <TableCell className="text-xs text-muted-foreground font-mono">{new Date(a.createdAt).toLocaleDateString("en-GB")}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button size="sm" className="h-7 text-xs gap-1" disabled={busy === a.id} onClick={() => decideApproval(a.id, "approve")}>
                            <Check size={11} /> Approve
                          </Button>
                          <Button variant="outline" size="sm" className="h-7 text-xs gap-1" disabled={busy === a.id} onClick={() => decideApproval(a.id, "reject")}>
                            <X size={11} /> Reject
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    {isOpen && (
                      <TableRow>
                        <TableCell colSpan={6} className="bg-muted/30 pl-4">
                          <PendingMemberDetails member={a} />
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
          )}
        </CardContent>
      </Card>
      </div>
      )}

      {/* Skill Requests — hidden by default, revealed by the top-right button.
          Approve here before a skill appears on a member's profile. */}
      {showSkillRequests && (
      <div ref={skillRequestsRef} className="scroll-mt-20">
      <Card className="overflow-hidden border-warning/30">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles size={15} className="text-warning" /> Skill Requests
                {pending.length > 0 && <Badge variant="warning" className="font-mono">{pending.length} pending</Badge>}
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                {user.role === "subteam-manager"
                  ? "Requests from members of your subteam."
                  : user.role === "team-manager"
                    ? "Requests from members of your team."
                    : "Requests from all members."}{" "}
                Approve a request and it will show on the member's profile; pending requests stay hidden.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No pending skill requests in your scope.</p>
          ) : (
            <div className="space-y-2">
              {(() => {
                // Group pending requests by member
                const groups = new Map<string, any[]>()
                for (const r of pending) {
                  const key = r.memberId || r.member
                  if (!groups.has(key)) groups.set(key, [])
                  groups.get(key)!.push(r)
                }
                return Array.from(groups.entries()).map(([key, reqs]) => {
                  const first = reqs[0]
                  const expanded = expandedSkillMembers.has(key)
                  const ids = reqs.map(r => r.id)
                  return (
                    <div key={key} className="rounded-lg border border-border bg-card overflow-hidden">
                      <div className="flex items-center justify-between gap-3 p-3 flex-wrap">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MemberAvatar member={{ id: first.memberId, name: first.memberName || first.member, initials: first.initials } as Member} />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground leading-none">{first.memberName || first.member}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{first.team} / {first.subteam} · {reqs.length} skill{reqs.length > 1 ? "s" : ""} requested</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Button size="sm" className="h-7 text-xs gap-1" disabled={busy === ids.join(",")} onClick={() => approveAllSkills(ids)}>
                            <Check size={11} /> Approve all ({reqs.length})
                          </Button>
                          <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => setExpandedSkillMembers(prev => {
                            const next = new Set(prev)
                            if (next.has(key)) next.delete(key); else next.add(key)
                            return next
                          })}>
                            {expanded ? "Hide" : "Show"} details <ChevronDown size={11} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
                          </Button>
                        </div>
                      </div>
                      {expanded && (
                        <div className="border-t border-border/60 divide-y divide-border/40">
                          {reqs.map(r => (
                            <div key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 flex-wrap">
                              <div className="flex items-center gap-2 min-w-0">
                                <Badge variant="secondary" className="font-mono text-[11px]">{r.skillName || r.skill}</Badge>
                                <span className="text-[11px] text-muted-foreground font-mono">{r.requested || ""}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button size="sm" className="h-7 text-xs gap-1" disabled={busy === r.id} onClick={() => decideSkill(r.id, "approve")}>
                                  <Check size={11} /> Approve
                                </Button>
                                <Button variant="outline" size="sm" className="h-7 text-xs gap-1" disabled={busy === r.id} onClick={() => decideSkill(r.id, "reject")}>
                                  <X size={11} /> Reject
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })
              })()}
            </div>
          )}
        </CardContent>
      </Card>
      </div>
      )}

      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-44">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search by name or email…" value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-8 text-xs" />
            </div>
            <Select value={teamPick} onValueChange={v => { setTeamPick(v); setSubPick("all") }}>
              <SelectTrigger className="w-40 h-8 text-xs"><SelectValue placeholder="Team" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All teams</SelectItem>
                {teams.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={subPick} onValueChange={setSubPick}>
              <SelectTrigger className="w-40 h-8 text-xs"><SelectValue placeholder="Subteam" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All subteams</SelectItem>
                {subOptions.map(st => <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {dirty && (
              <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setTeamPick("all"); setSubPick("all") }} className="gap-1.5 text-muted-foreground h-8">
                <Filter size={13} /> Clear filters
              </Button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground mt-2 font-mono">{membersLoading ? "Loading members…" : `${filtered.length} of ${members.length} shown`}</p>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        {membersLoading ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Member</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Team / Subteam</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Skill requests</TableHead>
                <TableHead>Current tasks</TableHead>
                <TableHead className="text-right pr-4">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[0, 1, 2, 3, 4].map(i => (
                <TableRow key={i}>
                  <TableCell className="pl-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-muted animate-pulse" />
                      <div className="space-y-1.5">
                        <div className="h-3 w-28 rounded bg-muted animate-pulse" />
                        <div className="h-2.5 w-40 rounded bg-muted/70 animate-pulse" />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell><div className="h-3 w-16 rounded bg-muted animate-pulse" /></TableCell>
                  <TableCell><div className="h-3 w-24 rounded bg-muted animate-pulse" /></TableCell>
                  <TableCell><div className="h-5 w-16 rounded-full bg-muted animate-pulse" /></TableCell>
                  <TableCell><div className="h-3 w-10 rounded bg-muted animate-pulse" /></TableCell>
                  <TableCell><div className="h-3 w-10 rounded bg-muted animate-pulse" /></TableCell>
                  <TableCell className="text-right pr-4"><div className="ml-auto h-7 w-20 rounded-md bg-muted animate-pulse" /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : filtered.length === 0 ? (
          <CardContent className="py-16 text-center text-sm text-muted-foreground">No members match these filters.</CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Member</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Team / Subteam</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Skill requests</TableHead>
                <TableHead>Current tasks</TableHead>
                <TableHead className="text-right pr-4">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map(m => {
                const mPending = pending.filter(p => p.memberId === m.id)
                const mTasks = tasks.filter(t => (t.assigneeIds?.includes(m.id) || t.assigneeId === m.id) && t.status !== "Completed")
                const manageable = !!(m as any).canManage
                const open = expanded === m.id
                const saving = busy === m.id
                return (
                  <Fragment key={m.id}>
                    <TableRow className={saving ? "opacity-60" : undefined} aria-busy={saving}>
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
                        <div className="flex items-center gap-2">
                          <Badge variant={m.role === "Member" ? "secondary" : m.role === "Organization Owner" ? "default" : "outline"} className="text-[11px] whitespace-nowrap">
                            {m.role}
                          </Badge>
                          {saving && <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Loader2 size={11} className="animate-spin" /> Saving…</span>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="text-xs text-foreground whitespace-nowrap truncate max-w-44">
                          {m.team || "Not assigned yet"}{m.subteams.length > 0 ? ` · ${m.subteams.join(", ")}` : ""}
                        </p>
                      </TableCell>
                      <TableCell>
                        {(m as any).isBlocked
                          ? <Badge variant="destructive">Blocked</Badge>
                          : <Badge variant="success">Active</Badge>}
                      </TableCell>
                      <TableCell>
                        {mPending.length > 0
                          ? <Badge variant="warning">{mPending.length} pending</Badge>
                          : <span className="text-xs text-muted-foreground">None</span>}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{mTasks.length}</TableCell>
                      <TableCell className="text-right pr-4">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setSelected(m)}>Profile</Button>
                          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setExpanded(open ? null : m.id)}>
                            {open ? "Hide" : "Details"}
                          </Button>
                          {manageable && (
                            <>
                              <Button size="sm" className="h-7 text-xs gap-1" onClick={() => setAssignTo(m)}>
                                <Plus size={11} /> Assign work
                              </Button>
                              <Button
                                variant={(m as any).isBlocked ? "outline" : "destructive"}
                                size="sm" className="h-7 text-xs"
                                disabled={busy === m.id}
                                onClick={() => run(m.id, () => membersApi.setAccess(m.id, !(m as any).isBlocked).then(() => membersQuery.refresh()))}
                              >
                                {(m as any).isBlocked ? "Unblock" : "Block"}
                              </Button>
                              {canAssignMemberTo(user, m) && (
                                <Button variant="outline" size="sm" className="h-7 text-xs gap-1" disabled={saving} onClick={() => setEditing(m)}>
                                  <Pencil size={11} /> Team & role
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    {open && (
                      <TableRow>
                        <TableCell colSpan={7} className="bg-muted/30 pl-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
                            <div className="space-y-2">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Skill requests</p>
                              {mPending.length === 0 && <p className="text-xs text-muted-foreground">No pending requests.</p>}
                              {mPending.map(p => (
                                <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
                                  <span className="text-xs font-medium text-foreground">{p.skillName}</span>
                                  <div className="flex gap-1.5">
                                    <Button size="sm" className="h-7 text-xs gap-1" disabled={!manageable || busy === p.id}
                                      onClick={() => decideSkill(p.id, "approve")}>
                                      <Check size={11} /> Approve
                                    </Button>
                                    <Button variant="outline" size="sm" className="h-7 text-xs gap-1" disabled={!manageable || busy === p.id}
                                      onClick={() => decideSkill(p.id, "reject")}>
                                      <X size={11} /> Reject
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div className="space-y-2">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Current tasks</p>
                              {mTasks.length === 0 && <p className="text-xs text-muted-foreground">No current tasks.</p>}
                              {mTasks.map(t => (
                                <div key={t.id} className="rounded-lg border border-border bg-card px-3 py-2 flex items-center justify-between gap-2">
                                  <span className="text-xs font-medium text-foreground truncate">{t.title}</span>
                                  <Badge variant="secondary" className="text-[10px] shrink-0">{t.status}</Badge>
                                </div>
                              ))}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <MemberDialog
        member={selected}
        open={!!selected}
        onOpenChange={o => !o && setSelected(null)}
      />

      <TaskModal
        open={!!assignTo}
        task={null}
        defaultColumn="To Do"
        projects={projects}
        defaultProjectId={projects[0]?.id || ""}
        currentUserId={user.id}
        currentUserName={user.name || "Manager"}
        currentUserRole={user.role}
        presetAssignee={assignTo ? { id: assignTo.id, name: assignTo.name } : undefined}
        canEdit
        canStatus
        canAssign
        canDelete={false}
        assignOptions={assignOptions}
        onCreateProject={user.role === "subteam-manager" || user.role === "member" ? undefined : createProjectInline}
        onSave={saveAssignedTask}
        onDelete={() => { }}
        onClose={() => setAssignTo(null)}
      />

      <AssignMemberDialog
        member={editing}
        open={!!editing}
        onOpenChange={o => !o && setEditing(null)}
        editor={user}
        teams={teams}
        onSubmit={payload => {
          const target = editing
          setEditing(null)
          if (target) run(target.id, () => membersApi.assignMember(target.id, {
            teamId: payload.teamId, subteamId: payload.subteamId, role: payload.role,
          }).then(() => membersQuery.refresh()))
        }}
      />
    </div>
  )
}
