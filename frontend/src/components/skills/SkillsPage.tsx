import { useState, useEffect } from "react"
import { Member } from "@/types/app"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MultiSelect, MultiSelectOption } from "@/components/ui/multi-select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { skillsApi } from "@/lib/api"
import { readCache, useCachedQuery } from "@/lib/query-cache"
import { subteamScope, teamScope, useUser } from "@/lib/user-context"
import { AlertCircle, CheckCircle2, Plus, X, XCircle } from "lucide-react"

export function SkillsPage({ embedded = false, forceMember = false }: { embedded?: boolean; forceMember?: boolean } = {}) {
  const user = useUser()
  const tScope = teamScope(user)
  const stScope = subteamScope(user)
  const isMember = forceMember || user.role === "member"

  const pendingQuery = useCachedQuery(isMember ? null : "skills:pending", () => skillsApi.getPendingSkills())
  const catalogQuery = useCachedQuery("skills:catalog", () => skillsApi.getSkillsCatalog())
  const scopePending = (list: any[] | undefined) => (isMember || !list ? [] : list.filter((r: any) => {
    if (tScope && r.team !== tScope) return false
    if (stScope && r.subteam !== stScope) return false
    return true
  }))
  const [pending, setPending] = useState<any[]>(() => scopePending(readCache<any[]>("skills:pending")))
  const [catalog, setCatalog] = useState<any[]>(() => readCache<any>("skills:catalog")?.catalog || [])
  const [mySkills, setMySkills] = useState<string[]>(() => readCache<any>("skills:catalog")?.mySkills?.filter((x: any) => x.status === "APPROVED").map((x: any) => x.name) || [])
  const [myPending, setMyPending] = useState<string[]>(() => readCache<any>("skills:catalog")?.mySkills?.filter((x: any) => x.status === "PENDING").map((x: any) => x.name) || [])
  const [requesting, setRequesting] = useState(false)
  const [skillInput, setSkillInput] = useState("")
  const [selectedSkills, setSelectedSkills] = useState<string[]>([])
  const [customCategory, setCustomCategory] = useState("General")
  const [addCatalogOpen, setAddCatalogOpen] = useState(false)
  const [newCatSkill, setNewCatSkill] = useState("")
  const [newCatCategory, setNewCatCategory] = useState("Software")
  const [catError, setCatError] = useState<string | null>(null)
  const [reqError, setReqError] = useState<string | null>(null)
  const [skillsError, setSkillsError] = useState<string | null>(null)

  const reloadSkills = () => {
    pendingQuery.refresh()
    catalogQuery.refresh()
  }

  useEffect(() => {
    setPending(scopePending(pendingQuery.data))
  }, [pendingQuery.data, tScope, stScope, isMember])

  useEffect(() => {
    const res = catalogQuery.data
    if (!res) return
    setCatalog(res.catalog || [])
    setMySkills(res.mySkills?.filter((s: any) => s.status === "APPROVED").map((s: any) => s.name) || [])
    setMyPending(res.mySkills?.filter((s: any) => s.status === "PENDING").map((s: any) => s.name) || [])
  }, [catalogQuery.data])

  function approve(id: string) {
    skillsApi.approveSkill(id).then(() => {
      setPending(p => p.filter(x => x.id !== id))
      reloadSkills()
    })
  }
  function reject(id: string) {
    skillsApi.rejectSkill(id).then(() => {
      setPending(p => p.filter(x => x.id !== id))
      reloadSkills()
    })
  }

  function addSkillChip(name: string) {
    const n = name.trim()
    if (!n) return
    if (selectedSkills.some(s => s.toLowerCase() === n.toLowerCase())) return
    setSelectedSkills(prev => [...prev, n])
    setSkillInput("")
  }

  function removeSkillChip(name: string) {
    setSelectedSkills(prev => prev.filter(s => s.toLowerCase() !== name.toLowerCase()))
  }

  function handleRequestSkill() {
    setReqError(null)
    // If there's leftover text in the input, add it as a chip first
    const leftover = skillInput.trim()
    const targets = leftover ? [...selectedSkills, leftover] : [...selectedSkills]
    const unique = Array.from(new Set(targets.map(n => n.trim()).filter(Boolean)))
    if (unique.length === 0) {
      setReqError("Please enter or select at least one skill name.")
      return
    }
    const dupApproved = unique.find(n => mySkills.some(s => s.toLowerCase() === n.toLowerCase()))
    if (dupApproved) {
      setReqError(`"${dupApproved}" is already approved on your profile.`)
      return
    }
    const dupPending = unique.find(n => myPending.some(s => s.toLowerCase() === n.toLowerCase()))
    if (dupPending) {
      setReqError(`A request for "${dupPending}" is already pending manager approval.`)
      return
    }

    setSkillsError(null)
    setMyPending(p => [...p, ...unique])
    setSelectedSkills([])
    setSkillInput("")
    setRequesting(false)

    Promise.all(unique.map(n => skillsApi.requestSkill(n, customCategory)))
      .then(() => reloadSkills())
      .catch((err: any) => {
        setMyPending(p => p.filter(n => !unique.includes(n)))
        setSkillsError(err.message || "Failed to submit skill request.")
      })
  }

  function handleAddCatalogSkill() {
    setCatError(null)
    const name = newCatSkill.trim()
    if (!name) {
      setCatError("Please enter a skill name.")
      return
    }

    const tempId = `tmp-skill-${Date.now()}`
    const category = newCatCategory
    setSkillsError(null)
    setCatalog(prev => [...prev, { id: tempId, name, category }])
    setNewCatSkill("")
    setAddCatalogOpen(false)

    skillsApi.createSkill(name, category)
      .then(() => reloadSkills())
      .catch((err: any) => {
        setCatalog(prev => prev.filter(c => c.id !== tempId))
        setSkillsError(err.message || "Failed to create skill.")
      })
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        {embedded ? (
          <p className="text-xs text-muted-foreground">Your approved skills and pending requests. Managers approve requests in the Skills page.</p>
        ) : (
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Skills</h1>
            <p className="text-muted-foreground text-sm mt-0.5">
              {isMember ? "Your skill profile and pending requests" : "Review and approve member skill requests"}
            </p>
          </div>
        )}
        {isMember && (
          <Button size="sm" className="gap-1.5" onClick={() => { setReqError(null); setRequesting(true) }}>
            <Plus size={13} /> Request Skill
          </Button>
        )}
      </div>

      {skillsError && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 flex items-center gap-2 text-xs text-destructive">
          <AlertCircle size={14} className="shrink-0" />
          <span className="flex-1">{skillsError}</span>
          <button type="button" onClick={() => setSkillsError(null)} className="p-1 rounded-md hover:bg-destructive/10">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Member view */}
      {isMember && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">My Approved Skills</CardTitle>
              <CardDescription className="text-xs">Skills verified by your manager — appear in search results</CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {mySkills.length === 0 ? (
                <p className="text-sm text-muted-foreground">No approved skills yet. Click &quot;Request Skill&quot; to add.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {mySkills.map(s => (
                    <Badge key={s} variant="success" className="gap-1.5 text-xs py-1 px-2.5">
                      <CheckCircle2 size={11} /> {s}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Pending Requests</CardTitle>
              <CardDescription className="text-xs">Awaiting manager approval · not yet searchable</CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {myPending.length === 0
                ? <p className="text-sm text-muted-foreground">No pending requests</p>
                : (
                  <div className="flex flex-wrap gap-2">
                    {myPending.map(s => (
                      <Badge key={s} variant="warning" className="gap-1.5 text-xs py-1 px-2.5">
                        <AlertCircle size={11} /> {s}
                      </Badge>
                    ))}
                  </div>
                )
              }
            </CardContent>
          </Card>
        </div>
      )}

      {/* Manager / Owner view */}
      {!isMember && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="col-span-1 lg:col-span-2">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Pending Approvals</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      {stScope ? `${stScope} subteam` : tScope ? `${tScope} team` : "Organization-wide"} · awaiting your review
                    </CardDescription>
                  </div>
                  {pending.length > 0 && <Badge variant="warning" className="font-mono">{pending.length} pending</Badge>}
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                {pending.length === 0 ? (
                  <div className="text-center py-12">
                    <CheckCircle2 size={32} className="mx-auto mb-3 text-success opacity-60" />
                    <p className="text-sm font-medium text-foreground">All caught up</p>
                    <p className="text-xs text-muted-foreground mt-1">No pending skill approvals in your scope</p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-3">Member</TableHead>
                        <TableHead>Team / Subteam</TableHead>
                        <TableHead>Skill</TableHead>
                        <TableHead>Requested</TableHead>
                        <TableHead className="text-right pr-3">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pending.map(r => (
                        <TableRow key={r.id}>
                          <TableCell className="pl-3">
                            <div className="flex items-center gap-2.5">
                              <Avatar className="w-7 h-7">
                                <AvatarFallback className="text-xs bg-accent text-accent-foreground">{r.initials}</AvatarFallback>
                              </Avatar>
                              <span className="text-sm font-medium text-foreground">{r.member}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{r.team} / {r.subteam}</TableCell>
                          <TableCell><Badge variant="secondary" className="font-mono">{r.skill}</Badge></TableCell>
                          <TableCell className="text-xs text-muted-foreground font-mono">{r.requested}</TableCell>
                          <TableCell className="text-right pr-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button size="sm" className="h-7 text-xs gap-1" onClick={() => approve(r.id)}>
                                <CheckCircle2 size={12} /> Approve
                              </Button>
                              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => reject(r.id)}>
                                <XCircle size={12} /> Reject
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm">Skill Catalog</CardTitle>
                  <CardDescription className="text-xs">Approved members per skill</CardDescription>
                </div>
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => { setCatError(null); setAddCatalogOpen(true) }}>
                  <Plus size={11} /> Add Skill
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-2.5">
              {catalog.map(s => {
                const count = s.count || 0
                return (
                  <div key={s.id} className="flex items-center gap-2">
                    <span className="text-sm text-foreground flex-1">{s.name}</span>
                    <Progress value={Math.min(count * 10, 100)} className="w-16 h-1.5 bg-secondary" />
                    <span className="text-xs font-mono text-muted-foreground w-4 text-right">{count}</span>
                  </div>
                )
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Skill request dialog */}
      <Dialog open={requesting} onOpenChange={setRequesting}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Request a New Skill</DialogTitle>
            <DialogDescription>Type to add skills; pick suggestions from the catalog. Multiple skills can be added at once.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Add skills (type and press Enter, or pick a suggestion)</label>
              <div className="flex flex-wrap gap-1.5 p-2 rounded-md border border-input bg-background min-h-[40px]">
                {selectedSkills.map(s => (
                  <span key={s} className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-primary text-xs font-medium">
                    {s}
                    <button type="button" onClick={() => removeSkillChip(s)} className="text-primary/70 hover:text-primary"><X size={11} /></button>
                  </span>
                ))}
                <input
                  className="flex-1 min-w-[120px] bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  placeholder={selectedSkills.length === 0 ? "e.g. ROS2 Humble, SolidWorks..." : "Add another..."}
                  value={skillInput}
                  onChange={e => setSkillInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault()
                      if (skillInput.trim()) addSkillChip(skillInput)
                    } else if (e.key === "Backspace" && !skillInput && selectedSkills.length > 0) {
                      removeSkillChip(selectedSkills[selectedSkills.length - 1])
                    }
                  }}
                />
              </div>
            </div>

            {/* Suggestions from catalog */}
            {(() => {
              const q = skillInput.trim().toLowerCase()
              const suggestions = catalog
                .filter(s => !selectedSkills.some(x => x.toLowerCase() === s.name.toLowerCase()))
                .filter(s => !q || s.name.toLowerCase().includes(q) || (s.category || "").toLowerCase().includes(q))
                .slice(0, 8)
              if (suggestions.length === 0) return null
              return (
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">Suggestions</p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => addSkillChip(s.name)}
                        className="px-2.5 py-1 rounded-full border border-border bg-muted/40 text-xs text-foreground hover:bg-primary/10 hover:border-primary/40 transition-colors"
                      >
                        {s.name} <span className="text-muted-foreground">({s.category || "General"})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Category (for new skills)</label>
              <Select value={customCategory} onValueChange={setCustomCategory}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Software">Software</SelectItem>
                  <SelectItem value="Hardware">Hardware / Embedded</SelectItem>
                  <SelectItem value="Robotics">Robotics / Autonomous</SelectItem>
                  <SelectItem value="Design">Mechanical / Design</SelectItem>
                  <SelectItem value="Media">Media & PR</SelectItem>
                  <SelectItem value="General">General</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {reqError && (
              <p className="text-xs font-medium text-destructive bg-destructive/10 p-2.5 rounded-lg">
                {reqError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRequesting(false)}>Cancel</Button>
            <Button onClick={handleRequestSkill}>Submit Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add to Catalog Dialog (Manager/Owner) */}
      <Dialog open={addCatalogOpen} onOpenChange={setAddCatalogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Skill to Catalog</DialogTitle>
            <DialogDescription>Register a new skill in the organization catalog so members can select and verify it.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Skill Name</label>
              <Input
                placeholder="e.g. Next.js, Altium Designer, OpenCV"
                value={newCatSkill}
                onChange={e => setNewCatSkill(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Category</label>
              <Select value={newCatCategory} onValueChange={setNewCatCategory}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Software">Software</SelectItem>
                  <SelectItem value="Hardware">Hardware / Embedded</SelectItem>
                  <SelectItem value="Robotics">Robotics / Autonomous</SelectItem>
                  <SelectItem value="Design">Mechanical / Design</SelectItem>
                  <SelectItem value="Media">Media & PR</SelectItem>
                  <SelectItem value="General">General</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {catError && (
              <p className="text-xs font-medium text-destructive bg-destructive/10 p-2.5 rounded-lg">
                {catError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAddCatalogOpen(false)}>Cancel</Button>
            <Button onClick={handleAddCatalogSkill}>Add to Catalog</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
