import { useState, useEffect } from "react"
import { MemberAvatar, StatusBadge } from "@/components/common/StatusBadge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TabsContent } from "@/components/ui/tabs"
import { membersApi, teamsApi } from "@/lib/api"
import { readCache, useCachedQuery } from "@/lib/query-cache"
import { AppUser } from "@/lib/user-context"
import { Building2, Check, CheckCircle2, Pencil, Plus, Save, Trash2, X, XCircle } from "lucide-react"

export type ManagedTeamItem =
  | { type: "team"; teamId: string; name: string }
  | { type: "subteam"; teamId: string; subteamId: string; name: string }

export function sortSubteams(list: any[]) {
  return [...list].sort((a, b) => String(a.name).localeCompare(String(b.name)))
}

export function TeamsTab({ user }: { user: AppUser }) {
  const [managing, setManaging] = useState<ManagedTeamItem | null>(null)
  const [newName, setNewName] = useState("")
  const [addSubteam, setAddSubteam] = useState("")
  const [saved, setSaved] = useState(false)
  const teamsQuery = useCachedQuery("teams", () => teamsApi.getTeams())
  const allMembersQuery = useCachedQuery("members:{}", () => membersApi.getMembers().catch(() => []))
  const [teamsData, setTeamsData] = useState<any[]>(() => readCache<any[]>("teams") ?? [])
  const allMembers: any[] = Array.isArray(allMembersQuery.data) ? allMembersQuery.data : []
  const [createOpen, setCreateOpen] = useState(false)
  const [createName, setCreateName] = useState("")
  const [createSubteams, setCreateSubteams] = useState<string[]>([])
  const [createSubInput, setCreateSubInput] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editingSubId, setEditingSubId] = useState<string | null>(null)
  const [editingSubName, setEditingSubName] = useState("")

  const isOwner = user.role === "org-owner" || user.role === "dev"
  const isPending = (id: string) => id.startsWith("tmp-")

  const loadData = () => {
    teamsQuery.refresh()
    allMembersQuery.refresh()
  }

  useEffect(() => {
    if (Array.isArray(teamsQuery.data)) setTeamsData(teamsQuery.data)
  }, [teamsQuery.data])

  const ownTeam = teamsData.find(t => t.name === user.team) || teamsData[0]

  const items: ManagedTeamItem[] = isOwner
    ? teamsData.map(t => ({ type: "team" as const, teamId: t.id, name: t.name }))
    : teamsData.flatMap(t =>
        (t.subteams || []).map((s: any) => ({
          type: "subteam" as const,
          teamId: t.id,
          subteamId: s.id,
          name: s.name,
        }))
      )

  const managedTeam = managing ? teamsData.find(t => t.id === managing.teamId) : null
  const subteamsOfTeam: any[] = managedTeam?.subteams || []

  const membersForTeam = (teamName: string) => allMembers.filter(m => m.team === teamName)
  const membersForSubteam = (teamName: string, subteamName: string) =>
    allMembers.filter(m => m.team === teamName && (m.subteams || []).includes(subteamName))

  const managedPool = managing
    ? managing.type === "team"
      ? membersForTeam(managedTeam?.name || "")
      : membersForSubteam(managedTeam?.name || "", managing.name)
    : []

  function openManage(item: ManagedTeamItem) {
    setManaging(item)
    setNewName(item.name)
    setSaved(false)
    setAddSubteam("")
    setEditingSubId(null)
    setError(null)
  }

  // Applies a change to the local team list immediately; the server call runs in the background.
  function failWith(message: string, fallback: string) {
    setNotice(null)
    setError(message || fallback)
  }

  function addCreateSubteam() {
    const name = createSubInput.trim()
    if (!name) return
    if (createSubteams.some(n => n.toLowerCase() === name.toLowerCase())) {
      setError("That subteam is already in the list.")
      return
    }
    setError(null)
    setCreateSubteams(prev => [...prev, name])
    setCreateSubInput("")
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    const name = createName.trim()
    if (!name) return
    setError(null)

    if (isOwner) {
      const tempId = `tmp-team-${Date.now()}`
      const subNames = [...createSubteams]
      const tempTeam = {
        id: tempId,
        name,
        description: null,
        subteams: subNames.map((n, i) => ({ id: `tmp-sub-${Date.now()}-${i}`, name: n })),
      }
      setTeamsData(prev => [...prev, tempTeam])
      setCreateName("")
      setCreateSubteams([])
      setCreateSubInput("")
      setCreateOpen(false)

      teamsApi.createTeam(name)
        .then(async (created: any) => {
          const subs = await Promise.all(subNames.map(n => teamsApi.createSubteam(created.id, n).catch(() => null)))
          const failed = subs.filter(x => !x).length
          setTeamsData(prev => prev.map(t => t.id === tempId
            ? { ...created, subteams: sortSubteams(subs.filter(Boolean)) }
            : t))
          if (failed > 0) failWith(`${failed} subteam(s) could not be created.`, "Some subteams failed.")
        })
        .catch((err: any) => {
          setTeamsData(prev => prev.filter(t => t.id !== tempId))
          failWith(err.message, "Failed to create team.")
        })
      return
    }

    if (!ownTeam) {
      setError("You are not assigned to a team")
      return
    }
    const teamId = ownTeam.id
    const tempId = `tmp-sub-${Date.now()}`
    setTeamsData(prev => prev.map(t => t.id === teamId
      ? { ...t, subteams: sortSubteams([...(t.subteams || []), { id: tempId, name }]) }
      : t))
    setCreateName("")
    setCreateOpen(false)
    teamsApi.createSubteam(teamId, name)
      .then((created: any) => setTeamsData(prev => prev.map(t => t.id === teamId
        ? { ...t, subteams: sortSubteams((t.subteams || []).map((s: any) => s.id === tempId ? created : s)) }
        : t)))
      .catch((err: any) => {
        setTeamsData(prev => prev.map(t => t.id === teamId
          ? { ...t, subteams: (t.subteams || []).filter((s: any) => s.id !== tempId) }
          : t))
        failWith(err.message, "Failed to add subteam.")
      })
  }

  function handleRename() {
    if (!managing || !newName.trim()) return
    const name = newName.trim()
    const teamId = managing.teamId
    const subId = managing.type === "subteam" ? managing.subteamId : null
    const previousName = managing.name
    setError(null)

    setTeamsData(prev => prev.map(t => {
      if (t.id !== teamId) return t
      if (!subId) return { ...t, name }
      return { ...t, subteams: sortSubteams((t.subteams || []).map((s: any) => s.id === subId ? { ...s, name } : s)) }
    }))
    setManaging({ ...managing, name })
    setSaved(true)

    const request = subId
      ? teamsApi.updateSubteam(teamId, subId, name)
      : teamsApi.updateTeam(teamId, name)
    request.catch((err: any) => {
      setTeamsData(prev => prev.map(t => {
        if (t.id !== teamId) return t
        if (!subId) return { ...t, name: previousName }
        return { ...t, subteams: sortSubteams((t.subteams || []).map((s: any) => s.id === subId ? { ...s, name: previousName } : s)) }
      }))
      setSaved(false)
      setManaging(m => m ? { ...m, name: previousName } : m)
      setNewName(previousName)
      failWith(err.message, "Failed to rename.")
    })
  }

  function handleAddSubteamInManage() {
    if (!managing || !addSubteam.trim()) return
    const name = addSubteam.trim()
    const teamId = managing.teamId
    const tempId = `tmp-sub-${Date.now()}`
    setError(null)
    setAddSubteam("")
    setTeamsData(prev => prev.map(t => t.id === teamId
      ? { ...t, subteams: sortSubteams([...(t.subteams || []), { id: tempId, name }]) }
      : t))
    teamsApi.createSubteam(teamId, name)
      .then((created: any) => setTeamsData(prev => prev.map(t => t.id === teamId
        ? { ...t, subteams: sortSubteams((t.subteams || []).map((s: any) => s.id === tempId ? created : s)) }
        : t)))
      .catch((err: any) => {
        setTeamsData(prev => prev.map(t => t.id === teamId
          ? { ...t, subteams: (t.subteams || []).filter((s: any) => s.id !== tempId) }
          : t))
        failWith(err.message, "Failed to add subteam.")
      })
  }

  function startEditSubteam(sub: any) {
    setEditingSubId(sub.id)
    setEditingSubName(sub.name)
    setError(null)
  }

  function saveSubteamRename(sub: any) {
    const name = editingSubName.trim()
    setEditingSubId(null)
    if (!managing || !name || name === sub.name) return
    const teamId = managing.teamId
    const previousName = sub.name
    setError(null)
    setTeamsData(prev => prev.map(t => t.id === teamId
      ? { ...t, subteams: sortSubteams((t.subteams || []).map((s: any) => s.id === sub.id ? { ...s, name } : s)) }
      : t))
    if (managing.type === "subteam" && managing.subteamId === sub.id) setManaging({ ...managing, name })
    teamsApi.updateSubteam(teamId, sub.id, name).catch((err: any) => {
      setTeamsData(prev => prev.map(t => t.id === teamId
        ? { ...t, subteams: sortSubteams((t.subteams || []).map((s: any) => s.id === sub.id ? { ...s, name: previousName } : s)) }
        : t))
      failWith(err.message, "Failed to rename subteam.")
    })
  }

  function handleDeleteSubteam(sub: any) {
    if (!managing) return
    if (!window.confirm(`Delete subteam "${sub.name}"?`)) return
    const teamId = managing.teamId
    setError(null)
    setTeamsData(prev => prev.map(t => t.id === teamId
      ? { ...t, subteams: (t.subteams || []).filter((s: any) => s.id !== sub.id) }
      : t))
    teamsApi.deleteSubteam(teamId, sub.id).catch((err: any) => {
      setTeamsData(prev => prev.map(t => t.id === teamId
        ? { ...t, subteams: sortSubteams([...(t.subteams || []), sub]) }
        : t))
      failWith(err.message, "Failed to delete subteam.")
    })
  }

  function handleDelete() {
    if (!managing) return
    const label = managing.type === "team" ? "team" : "subteam"
    if (!window.confirm(`Delete ${label} "${managing.name}"? This cannot be undone.`)) return
    const removed = managing
    const removedTeam = teamsData.find(t => t.id === removed.teamId)
    setError(null)
    setManaging(null)
    if (removed.type === "team") {
      setTeamsData(prev => prev.filter(t => t.id !== removed.teamId))
      teamsApi.deleteTeam(removed.teamId).catch((err: any) => {
        if (removedTeam) setTeamsData(prev => [...prev, removedTeam])
        failWith(err.message, "Failed to delete team.")
      })
    } else {
      const removedSub = (removedTeam?.subteams || []).find((s: any) => s.id === removed.subteamId)
      setTeamsData(prev => prev.map(t => t.id === removed.teamId
        ? { ...t, subteams: (t.subteams || []).filter((s: any) => s.id !== removed.subteamId) }
        : t))
      teamsApi.deleteSubteam(removed.teamId, removed.subteamId).catch((err: any) => {
        if (removedSub) {
          setTeamsData(prev => prev.map(t => t.id === removed.teamId
            ? { ...t, subteams: sortSubteams([...(t.subteams || []), removedSub]) }
            : t))
        }
        failWith(err.message, "Failed to delete subteam.")
      })
    }
  }

  return (
    <>
      <TabsContent value="teams" className="mt-4">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">
                  {user.role === "team-manager" ? `${user.team} — Subteams` : "Teams & Subteams"}
                </CardTitle>
                <CardDescription>
                  {user.role === "team-manager" ? "Manage your team's subteams" : "Manage all organization teams"}
                </CardDescription>
              </div>
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() => { setError(null); setCreateName(""); setCreateOpen(true) }}
                disabled={!isOwner && !ownTeam}
              >
                <Plus size={13} />{user.role === "team-manager" ? "Add Subteam" : "Add Team"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {notice && <p className="mb-3 text-xs text-muted-foreground">{notice}</p>}
            {error && !createOpen && managing === null && <p className="mb-3 text-xs text-destructive">{error}</p>}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{isOwner ? "Team" : "Subteam"}</TableHead>
                  <TableHead>Members</TableHead>
                  <TableHead>Free Now</TableHead>
                  <TableHead>Missing Routine</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-xs text-muted-foreground py-8">
                    No {isOwner ? "teams" : "subteams"} yet. Create them to manage members.
                  </TableCell></TableRow>
                ) : items.map(item => {
                  const pool = item.type === "team"
                    ? membersForTeam(item.name)
                    : membersForSubteam(managedTeamName(teamsData, item.teamId), item.name)
                  return (
                    <TableRow key={`${item.type}-${item.teamId}-${item.name}`}>
                      <TableCell className="font-medium text-sm text-foreground">
                        {item.name}
                        {isPending(item.type === "subteam" ? item.subteamId : item.teamId) && <span className="ml-2 text-[10px] font-normal text-muted-foreground">Saving…</span>}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{pool.length}</TableCell>
                      <TableCell><Badge variant="muted" className="font-mono">{pool.filter(m => m.status === "free").length}</Badge></TableCell>
                      <TableCell><span className="text-xs text-muted-foreground">{pool.filter(m => m.status === "missing").length}</span></TableCell>
                      <TableCell>
                        <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => openManage(item)} disabled={isPending(item.type === "subteam" ? item.subteamId : item.teamId)}>
                          <Pencil size={11} />Manage
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{isOwner ? "Create Team" : "Create Subteam"}</DialogTitle>
            <DialogDescription>
              {isOwner ? "Create a new team and its subteams." : `Add a subteam under ${ownTeam?.name || "your team"}.`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{isOwner ? "Team name" : "Subteam name"}</label>
              <Input
                autoFocus
                placeholder={isOwner ? "e.g. UMRT" : "e.g. Software"}
                value={createName}
                onChange={e => setCreateName(e.target.value)}
              />
            </div>

            {isOwner && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Subteams (optional)</label>
                <div className="flex gap-2">
                  <Input
                    placeholder="e.g. Software"
                    value={createSubInput}
                    onChange={e => setCreateSubInput(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addCreateSubteam() } }}
                    className="flex-1"
                  />
                  <Button type="button" variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={addCreateSubteam} disabled={!createSubInput.trim()}>
                    <Plus size={13} />Add
                  </Button>
                </div>
                {createSubteams.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {createSubteams.map(name => (
                      <span key={name} className="inline-flex items-center gap-1 rounded-full bg-secondary border border-border pl-2.5 pr-1 py-0.5">
                        <span className="text-xs text-foreground">{name}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${name}`}
                          onClick={() => setCreateSubteams(prev => prev.filter(n => n !== name))}
                          className="p-0.5 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {error && <p className="text-xs text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!createName.trim()}>
                <Plus size={13} />Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Team / Subteam Manage Dialog */}
      <Dialog open={!!managing} onOpenChange={o => !o && setManaging(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <Building2 size={15} className="text-primary" />
              </div>
              Manage {managing?.type === "team" ? "Team" : "Subteam"}: {managing?.name}
            </DialogTitle>
            <DialogDescription>
              {managing?.type === "team" ? "Rename team, review subteams, and manage members." : "Manage subteam members and settings."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Rename */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{managing?.type === "team" ? "Team" : "Subteam"} Name</label>
              <div className="flex gap-2">
                <Input value={newName} onChange={e => { setNewName(e.target.value); setSaved(false) }} className="flex-1" />
                <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={handleRename} disabled={saved || newName === managing?.name || !newName.trim()}>
                  {saved ? <><CheckCircle2 size={13} /> Saved</> : <><Save size={13} /> Rename</>}
                </Button>
              </div>
            </div>

            {managing?.type === "team" && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Subteams</p>
                <div className="flex flex-wrap gap-1.5">
                  {subteamsOfTeam.map((s: any) => (
                    editingSubId === s.id ? (
                      <div key={s.id} className="flex items-center gap-1 rounded-full bg-card border border-primary/50 pl-2 pr-1 py-0.5">
                        <Input
                          autoFocus
                          value={editingSubName}
                          onChange={e => setEditingSubName(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === "Enter") { e.preventDefault(); saveSubteamRename(s) }
                            if (e.key === "Escape") setEditingSubId(null)
                          }}
                          className="h-6 text-xs w-28 border-0 bg-transparent px-1 focus-visible:ring-0"
                        />
                        <button type="button" aria-label="Save subteam name" onClick={() => saveSubteamRename(s)} disabled={!editingSubName.trim()} className="p-1 rounded-full text-emerald-500 hover:bg-emerald-500/10 disabled:opacity-40 transition-colors">
                          <Check size={12} />
                        </button>
                        <button type="button" aria-label="Cancel rename" onClick={() => setEditingSubId(null)} className="p-1 rounded-full text-muted-foreground hover:bg-secondary transition-colors">
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <div key={s.id} className="group flex items-center gap-0.5 rounded-full bg-secondary border border-border pl-2.5 pr-0.5 py-0.5">
                        <span className="text-xs text-foreground mr-1">{s.name}</span>
                        <button
                          type="button"
                          aria-label={`Rename ${s.name}`}
                          title="Rename"
                          onClick={() => startEditSubteam(s)}
                          disabled={isPending(s.id)}
                          className="p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-card transition-colors disabled:opacity-40"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${s.name}`}
                          title="Delete"
                          onClick={() => handleDeleteSubteam(s)}
                          disabled={isPending(s.id)}
                          className="p-1 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )
                  ))}
                  <div className="flex items-center gap-1">
                    <Input
                      placeholder="New subteam…"
                      value={addSubteam}
                      onChange={e => setAddSubteam(e.target.value)}
                      className="h-7 text-xs w-28"
                      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleAddSubteamInManage() } }}
                    />
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={!addSubteam.trim()} onClick={handleAddSubteamInManage}>
                      <Plus size={11} />Add
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {error && <p className="text-xs text-destructive">{error}</p>}

            {/* Members list */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Members ({managedPool.length})</p>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  {managedPool.filter(m => m.status === "free").length} free now
                </Badge>
              </div>
              <ScrollArea className="h-52 rounded-lg border border-border">
                <div className="divide-y divide-border">
                  {managedPool.length === 0
                    ? <p className="text-xs text-muted-foreground text-center py-8">No members in this {managing?.type === "team" ? "team" : "subteam"}</p>
                    : managedPool.map(m => (
                      <div key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                        <MemberAvatar member={m} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{m.name}</p>
                          <p className="text-[10px] text-muted-foreground">{m.batch} · {(m.subteams || []).join(", ")}</p>
                        </div>
                        <StatusBadge status={m.status} />
                      </div>
                    ))
                  }
                </div>
              </ScrollArea>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setManaging(null)}>Close</Button>
            <Button className="gap-1.5 text-destructive hover:text-destructive" variant="outline" onClick={handleDelete}>
              <XCircle size={13} /> Delete {managing?.type === "team" ? "Team" : "Subteam"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function managedTeamName(teams: any[], teamId: string): string {
  return teams.find(t => t.id === teamId)?.name || ""
}
