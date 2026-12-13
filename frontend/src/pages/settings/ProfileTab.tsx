import { useState, useLayoutEffect, useRef } from "react"
import { SkillsPage } from "@/components/skills/SkillsPage"
import { WorkContributions } from "@/pages/settings/WorkContributions"
import { DateOfBirthField, generateTrimesterBatches } from "@/Auth"
import { WhatsAppField } from "@/components/common/WhatsAppField"
import { isValidWhatsapp } from "@/lib/whatsapp"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { TabsContent } from "@/components/ui/tabs"
import { authApi, teamsApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { useUserCtx } from "@/lib/user-context"
import { CheckCircle2, Loader2, Save } from "lucide-react"

export function ProfileTab() {
  const { user, updateUser } = useUserCtx()
  const isTeamManager = user.role === "team-manager"
  // Org owners (and the hidden developer) have no batch/team/subteam assignment,
  // and team leads manage the whole team rather than a single subteam.
  const isTopLevel = user.role === "org-owner" || user.role === "dev"
  const showBatch = !isTopLevel
  const showTeam = !isTopLevel
  const showSubteam = !isTopLevel && !isTeamManager
  const batchChoices: { value: string; label: string }[] = generateTrimesterBatches()

  const [name, setName] = useState("")
  const [universityEmail, setUniversityEmail] = useState("")
  const [universityId, setUniversityId] = useState("")
  const [dateOfBirth, setDateOfBirth] = useState("")
  const [whatsapp, setWhatsapp] = useState("")
  const [batch, setBatch] = useState("")
  const [team, setTeam] = useState("")
  const [subteam, setSubteam] = useState("")
  const [profile, setProfile] = useState<any | null>(null)
  // The form is only mounted once the profile has been applied to state. If the
  // Selects mount with "" and then receive a value, Radix's hidden native select
  // dispatches a synthetic change with "" (the value has no matching option yet)
  // and the controlled state resets to empty.
  const [hydrated, setHydrated] = useState(false)
  const meQuery = useCachedQuery("me", () => authApi.getMe())
  const publicTeamsQuery = useCachedQuery("teams:public", () => teamsApi.getPublicTeams())
  const teamsData: any[] = Array.isArray(publicTeamsQuery.data) ? publicTeamsQuery.data : []
  const formLoaded = useRef(false)
  const loading = meQuery.loading
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // The database is the source of truth: load the full profile from the server
  const applyProfile = (p: any) => {
    setProfile(p)
    setName(p.name || "")
    setUniversityEmail(p.universityEmail || "")
    setUniversityId(p.universityId || "")
    setDateOfBirth(p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : "")
    setWhatsapp(p.whatsapp || "")
    setBatch(p.batch || "")
    setTeam(p.team || "")
    setSubteam(p.subteam || "")
    setHydrated(true)
  }

  // Fill the form once so background refreshes never overwrite what the user is typing
  useLayoutEffect(() => {
    if (meQuery.data) setProfile(meQuery.data)
    if (meQuery.data && !formLoaded.current) {
      formLoaded.current = true
      applyProfile(meQuery.data)
    }
    if (meQuery.error) {
      setError(meQuery.error.message || "Could not load your profile.")
      setHydrated(true)
    }
  }, [meQuery.data, meQuery.error])

  const teamOptions: string[] = teamsData.map(t => t.name)
  const subteamOptions: string[] = teamsData.find(t => t.name === team)?.subteams?.map((st: any) => st.name) ?? []
  const batchOptions = [...batchChoices]
  if (batch && !batchOptions.some(b => b.value === batch)) batchOptions.unshift({ value: batch, label: batch })

  const whatsappValid = isValidWhatsapp(whatsapp)
  const missingFields: string[] = []
  if (name.trim().length < 2) missingFields.push("Full name")
  if (!isTopLevel && !universityEmail.trim()) missingFields.push("University email")
  if (!isTopLevel && universityId.replace(/\s/g, "").length !== 10) missingFields.push("University ID (10 digits)")
  if (!batch && showBatch) missingFields.push("Trimester batch")
  if (!dateOfBirth) missingFields.push("Date of birth")
  if (!whatsappValid) missingFields.push("WhatsApp number")
  if (!team && showTeam) missingFields.push("Lab team")
  if (!subteam && showSubteam) missingFields.push("Subteam")

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)
    if (missingFields.length > 0) {
      setError(`Please complete: ${missingFields.join(", ")}.`)
      return
    }

    setSaving(true)
    try {
      const updated = await authApi.updateProfile({
        name: name.trim(),
        whatsapp: whatsapp.trim(),
        batch: showBatch ? batch : undefined,
        universityEmail: universityEmail.trim(),
        universityId: universityId.replace(/\s/g, ""),
        dateOfBirth,
        teamName: showTeam ? team : undefined,
        subteam: showSubteam ? subteam : undefined,
      })
      applyProfile(updated)
      updateUser({
        name: updated.name,
        initials: updated.initials,
        whatsapp: updated.whatsapp,
        batch: updated.batch,
        team: updated.team,
        subteam: updated.subteam,
        universityEmail: updated.universityEmail,
        universityId: updated.universityId,
        dateOfBirth: updated.dateOfBirth,
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (err: any) {
      setError(err.message || "Failed to save profile.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <TabsContent value="profile" className="mt-4 space-y-5">
      {/* Personal & team information */}
      <form onSubmit={handleSave}>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Personal & Team Information</CardTitle>
            <CardDescription>All fields are required. Changes are saved to the database.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {loading || !hydrated ? (
              <p className="text-xs text-muted-foreground animate-pulse">Loading your profile...</p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Full Name <span className="text-destructive">*</span></label>
                    <Input value={name} onChange={e => setName(e.target.value)} placeholder="Full name" />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Sign-in Email</label>
                    <Input value={profile?.email || user.email} disabled className="font-mono text-xs" />
                  </div>

                  {!isTopLevel && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground">University Email <span className="text-destructive">*</span></label>
                        <Input type="email" value={universityEmail} onChange={e => setUniversityEmail(e.target.value)} placeholder="student@bscse.uiu.ac.bd" />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground">University ID <span className="text-destructive">*</span></label>
                        <Input value={universityId} onChange={e => setUniversityId(e.target.value)} placeholder="10-digit ID" inputMode="numeric" />
                      </div>
                    </>
                  )}

                  <DateOfBirthField id="profile-dob" label="Date of Birth (dd/mm/yyyy)" value={dateOfBirth} onChange={setDateOfBirth} required />

                  <WhatsAppField
                    id="profile-whatsapp"
                    value={whatsapp}
                    onChange={setWhatsapp}
                    required
                  />

                  {showBatch && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">Trimester Batch <span className="text-destructive">*</span></label>
                      <Select value={batch} onValueChange={v => { if (v) setBatch(v) }}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select batch" />
                        </SelectTrigger>
                        <SelectContent>
                          {batchOptions.map(b => (
                            <SelectItem key={b.value} value={b.value} className="text-xs">{b.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {showTeam && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">Lab Team <span className="text-destructive">*</span></label>
                      <Select value={team} onValueChange={(value) => { if (!value) return; setTeam(value); setSubteam("") }}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select team" />
                        </SelectTrigger>
                        <SelectContent>
                          {teamOptions.length === 0 ? (
                            <div className="px-2 py-1.5 text-xs text-muted-foreground">No teams available</div>
                          ) : teamOptions.map(t => (
                            <SelectItem key={t} value={t} className="text-xs">{t}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {showSubteam && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">Subteam <span className="text-destructive">*</span></label>
                      <Select value={subteam} onValueChange={v => { if (v) setSubteam(v) }} disabled={subteamOptions.length === 0}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select subteam" />
                        </SelectTrigger>
                        <SelectContent>
                          {subteamOptions.length === 0 ? (
                            <div className="px-2 py-1.5 text-xs text-muted-foreground">No subteams available</div>
                          ) : subteamOptions.map(st => (
                            <SelectItem key={st} value={st} className="text-xs">{st}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {error && (
                  <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium">
                    {error}
                  </div>
                )}

                {saved && (
                  <div className="p-3 rounded-lg border border-success/30 bg-success/10 text-success text-xs font-medium flex items-center gap-1.5">
                    <CheckCircle2 size={16} /> Profile saved to the database.
                  </div>
                )}

                <Separator />

                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] text-muted-foreground">
                    {missingFields.length > 0 ? `Required: ${missingFields.join(", ")}` : "All required fields are complete."}
                  </p>
                  <Button type="submit" disabled={saving || missingFields.length > 0} className="gap-2">
                    {saving ? <><Loader2 size={14} className="animate-spin" /> Saving...</> : <><Save size={14} /> Save Profile</>}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </form>

      {/* Skills */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Skills</CardTitle>
          <CardDescription>Your approved skills and requests for new ones.</CardDescription>
        </CardHeader>
        <CardContent>
          <SkillsPage embedded forceMember />
        </CardContent>
      </Card>

      {/* Work Contributions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Work Contributions</CardTitle>
          <CardDescription>Projects and tasks assigned to you on the Projects & Kanban board.</CardDescription>
        </CardHeader>
        <CardContent>
          <WorkContributions />
        </CardContent>
      </Card>

    </TabsContent>
  )
}
