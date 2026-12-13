import { ALL_FEATURE_OPTIONS, ALL_PAGE_OPTIONS } from "@/routes/navigation"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TabsContent } from "@/components/ui/tabs"
import { UserRole, canViewScheduler, isOwnerLike, roleLabel, useUserCtx } from "@/lib/user-context"
import { cn } from "@/lib/utils"
import { CheckCircle2, Lock, Shield, XCircle } from "lucide-react"

export function AccessControlTab() {
  const { user, pagePerms, setPagePerms, featurePerms, setFeaturePerms } = useUserCtx()
  return (
    <>
        {/* Access Control — Org Owner / Developer only */}
        {isOwnerLike(user.role) && (
          <TabsContent value="access" className="mt-4 space-y-4">
            {/* Page Access Control */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Page Access</CardTitle>
                    <CardDescription>Toggle which pages each role can navigate to. Changes take effect immediately.</CardDescription>
                  </div>
                  <Badge variant="secondary" className="text-[10px] gap-1"><Shield size={10} />Live</Badge>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-40">Role</TableHead>
                      <TableHead>Allowed Pages</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(["team-manager", "subteam-manager", "member"] as UserRole[]).map(role => {
                      const allowed = pagePerms[role] ?? []
                      const pageOptions = ALL_PAGE_OPTIONS.filter(pg => (pg.id !== "meeting-planner" || canViewScheduler(role)) && (pg.id !== "manage-members" || role !== "member") && pg.id !== "developer")
                      return (
                        <TableRow key={role}>
                          <TableCell className="font-medium text-sm text-foreground align-top pt-3">{roleLabel(role)}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1.5">
                              {pageOptions.map(pg => {
                                const on = allowed.includes(pg.id)
                                return (
                                  <button
                                    key={pg.id}
                                    onClick={() => {
                                      const next = on
                                        ? allowed.filter(x => x !== pg.id)
                                        : [...allowed, pg.id]
                                      setPagePerms({ ...pagePerms, [role]: next })
                                    }}
                                    className={cn(
                                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition-all",
                                      on
                                        ? "bg-success/15 border-success/40 text-success hover:bg-success/25"
                                        : "bg-muted border-border text-muted-foreground/50 line-through hover:bg-accent"
                                    )}
                                  >
                                    {on ? <CheckCircle2 size={9} /> : <XCircle size={9} />}
                                    {pg.label}
                                  </button>
                                )
                              })}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
                <p className="text-[10px] text-muted-foreground mt-3 flex items-center gap-1">
                  <Lock size={9} /> Organization Owner always has full access and cannot be restricted.
                </p>
              </CardContent>
            </Card>

            {/* Feature Permissions */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Feature Permissions</CardTitle>
                <CardDescription>Grant or revoke specific capabilities per role. Click a badge to toggle.</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-40">Role</TableHead>
                      <TableHead>Scope</TableHead>
                      <TableHead>Capabilities</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {([
                      { roleKey: "org-owner" as UserRole, scope: "Entire org", locked: true },
                      { roleKey: "team-manager" as UserRole, scope: "Assigned team", locked: false },
                      { roleKey: "subteam-manager" as UserRole, scope: "Assigned subteam", locked: false },
                      { roleKey: "member" as UserRole, scope: "Own subteam(s)", locked: false },
                    ]).map(({ roleKey, scope, locked }) => {
                      const enabled = featurePerms[roleKey] ?? []
                      const allOpts = ALL_FEATURE_OPTIONS[roleKey] ?? enabled
                      return (
                        <TableRow key={roleKey}>
                          <TableCell className="font-medium text-sm text-foreground align-top pt-3">{roleLabel(roleKey)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground font-mono align-top pt-3 whitespace-nowrap">{scope}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1.5">
                              {allOpts.map(p => {
                                const on = enabled.includes(p)
                                if (locked) return (
                                  <span key={p} className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[10px] font-medium bg-secondary text-secondary-foreground">
                                    <CheckCircle2 size={9} className="text-success" />{p}
                                  </span>
                                )
                                return (
                                  <button
                                    key={p}
                                    onClick={() => {
                                      const next = on
                                        ? enabled.filter(x => x !== p)
                                        : [...enabled, p]
                                      setFeaturePerms({ ...featurePerms, [roleKey]: next })
                                    }}
                                    className={cn(
                                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition-all",
                                      on
                                        ? "bg-secondary border-border text-secondary-foreground hover:bg-accent"
                                        : "bg-muted border-border text-muted-foreground/40 line-through hover:bg-accent"
                                    )}
                                  >
                                    {on ? <CheckCircle2 size={9} className="text-success" /> : <XCircle size={9} className="text-destructive/50" />}
                                    {p}
                                  </button>
                                )
                              })}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

          </TabsContent>
        )}
    </>
  )
}
