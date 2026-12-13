import { Member } from "@/types/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { membersApi, skillsApi } from "@/lib/api"
import { useCachedQuery } from "@/lib/query-cache"
import { roleLabel, useUser } from "@/lib/user-context"
import { AlertCircle, CheckCircle2, XCircle } from "lucide-react"

export function PendingApprovals() {
  const user = useUser()
  const isManager = user.role === "org-owner" || user.role === "team-manager" || user.role === "subteam-manager"
  // Only the org owner and team managers can approve role changes; subteam managers review skills only
  const canReviewRoles = user.role === "org-owner" || user.role === "team-manager"
  const approvalsQuery = useCachedQuery(isManager ? "approvals:pending" : null, async () => {
    const [skills, roles] = await Promise.all([
      skillsApi.getPendingSkills().catch(() => []),
      canReviewRoles ? membersApi.getPendingRoles().catch(() => []) : Promise.resolve([]),
    ])
    return { skills: skills || [], roles: roles || [] }
  })
  const pendingSkills: any[] = approvalsQuery.data?.skills || []
  const pendingRoles: any[] = approvalsQuery.data?.roles || []
  const loading = approvalsQuery.loading
  const loadPending = () => approvalsQuery.refresh()

  if (!isManager) return null
  if (!loading && pendingSkills.length === 0 && pendingRoles.length === 0) return null

  const handleRoleAction = async (id: string, action: "approve" | "reject") => {
    try {
      await membersApi.updateRole(id, action)
      loadPending()
    } catch (e) {
      console.error(e)
    }
  }

  const handleSkillAction = async (id: string, action: "approve" | "reject") => {
    try {
      if (action === "approve") await skillsApi.approveSkill(id)
      else await skillsApi.rejectSkill(id)
      loadPending()
    } catch (e) {
      console.error(e)
    }
  }

  return (
    <Card className="border-warning/30 shadow-[0_4px_12px_oklch(var(--warning)/0.05)]">
      <CardHeader className="pb-3 border-b bg-warning/5 rounded-t-xl">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertCircle size={16} className="text-warning" />
              Pending Approvals
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Requires your review ({pendingRoles.length + pendingSkills.length} pending)
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <ScrollArea className="max-h-60">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow>
                <TableHead className="h-8 text-[10px] pl-4">Member</TableHead>
                <TableHead className="h-8 text-[10px]">Type</TableHead>
                <TableHead className="h-8 text-[10px]">Request</TableHead>
                <TableHead className="h-8 text-[10px] text-right pr-4">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {canReviewRoles && pendingRoles.map(r => (
                <TableRow key={`role-${r.id}`}>
                  <TableCell className="pl-4 py-2 text-xs font-medium">{r.name}</TableCell>
                  <TableCell className="py-2"><Badge variant="outline" className="text-[9px]">Role Change</Badge></TableCell>
                  <TableCell className="py-2 text-xs">Requested <span className="font-semibold text-primary">{roleLabel(r.requestedRole)}</span></TableCell>
                  <TableCell className="py-2 text-right pr-4">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-success hover:text-success hover:bg-success/10" onClick={() => handleRoleAction(r.id, "approve")}><CheckCircle2 size={13} /></Button>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => handleRoleAction(r.id, "reject")}><XCircle size={13} /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {pendingSkills.map(s => (
                <TableRow key={`skill-${s.id}`}>
                  <TableCell className="pl-4 py-2 text-xs font-medium">{s.memberName}</TableCell>
                  <TableCell className="py-2"><Badge variant="outline" className="text-[9px]">Skill</Badge></TableCell>
                  <TableCell className="py-2 text-xs">Requested <span className="font-semibold text-primary">{s.skillName}</span></TableCell>
                  <TableCell className="py-2 text-right pr-4">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-success hover:text-success hover:bg-success/10" onClick={() => handleSkillAction(s.id, "approve")}><CheckCircle2 size={13} /></Button>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => handleSkillAction(s.id, "reject")}><XCircle size={13} /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {loading && <TableRow><TableCell colSpan={4} className="text-center text-xs text-muted-foreground py-4">Loading...</TableCell></TableRow>}
            </TableBody>
          </Table>
        </ScrollArea>
      </CardContent>
    </Card>
  )
}
