import { useState, useEffect } from "react"
import { roleValueFromLabel } from "@/lib/roles"
import { AssignPayload, Member } from "@/types/app"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AppUser } from "@/lib/user-context"
import { Save } from "lucide-react"

export function AssignMemberDialog({ member, open, onOpenChange, editor, teams, onSubmit }: {
  member: Member | null
  open: boolean
  onOpenChange: (o: boolean) => void
  editor: AppUser
  teams: any[]
  onSubmit: (payload: AssignPayload) => void
}) {
  const isOwner = editor.role === "org-owner" || editor.role === "dev"
  const availableTeams = isOwner ? teams : teams.filter(t => t.name === editor.team)
  const [teamId, setTeamId] = useState("")
  const [subteamId, setSubteamId] = useState("")
  const [role, setRole] = useState<AssignPayload["role"]>("MEMBER")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !member) return
    const currentTeam = availableTeams.find(t => t.name === member.team)
    const team = currentTeam || availableTeams[0]
    const currentSub = team?.subteams?.find((s: any) => member.subteams.includes(s.name))
    setTeamId(team?.id || "")
    setSubteamId(currentSub?.id || team?.subteams?.[0]?.id || "")
    setRole(roleValueFromLabel(member.role))
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member?.id])

  const selectedTeam = availableTeams.find(t => t.id === teamId)
  const subteamOptions: any[] = selectedTeam?.subteams || []
  const roleOptions: { value: AssignPayload["role"]; label: string }[] = isOwner
    ? [
        { value: "MEMBER", label: "Member" },
        { value: "SUBTEAM_MANAGER", label: "Subteam Manager" },
        { value: "TEAM_MANAGER", label: "Team Manager" },
      ]
    : [
        { value: "MEMBER", label: "Member" },
        { value: "SUBTEAM_MANAGER", label: "Subteam Manager" },
      ]

  const handleTeamChange = (value: string) => {
    setTeamId(value)
    const next = availableTeams.find(t => t.id === value)
    setSubteamId(next?.subteams?.[0]?.id || "")
  }

  const handleSave = () => {
    if (!member) return
    if (!teamId) return setError("Select a team.")
    if (role !== "TEAM_MANAGER" && !subteamId) return setError("Select a subteam.")
    const subteam = subteamOptions.find(s => s.id === subteamId)
    onSubmit({
      teamId,
      teamName: selectedTeam?.name || "",
      subteamId: role === "TEAM_MANAGER" ? null : subteamId,
      subteamName: role === "TEAM_MANAGER" ? null : subteam?.name || null,
      role,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Team & Role</DialogTitle>
          <DialogDescription>
            {member ? `Move ${member.name} to a team or subteam, or change their role.` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Team</label>
            <Select value={teamId} onValueChange={handleTeamChange} disabled={!isOwner}>
              <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Choose team" /></SelectTrigger>
              <SelectContent>
                {availableTeams.map(t => <SelectItem key={t.id} value={t.id} className="text-xs">{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Subteam</label>
            <Select value={subteamId} onValueChange={setSubteamId} disabled={role === "TEAM_MANAGER"}>
              <SelectTrigger className="h-9 text-xs"><SelectValue placeholder={role === "TEAM_MANAGER" ? "All subteams" : "Choose subteam"} /></SelectTrigger>
              <SelectContent>
                {subteamOptions.map((s: any) => <SelectItem key={s.id} value={s.id} className="text-xs">{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Role</label>
            <Select value={role} onValueChange={v => setRole(v as AssignPayload["role"])}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {roleOptions.map(o => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={!member}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
