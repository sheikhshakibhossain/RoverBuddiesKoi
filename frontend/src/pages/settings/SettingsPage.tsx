import { AccessControlTab } from "@/pages/settings/AccessControlTab"
import { AccountTab } from "@/pages/settings/AccountTab"
import { OrganizationOwnersCard } from "@/pages/settings/OwnerAccountsTab"
import { ProfileTab } from "@/pages/settings/ProfileTab"
import { RoutineTab } from "@/pages/settings/RoutineTab"
import { SemesterTab } from "@/pages/settings/SemesterTab"
import { TeamsTab } from "@/pages/settings/TeamsTab"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { isOwnerLike, roleLabel, useUserCtx } from "@/lib/user-context"
import { Calendar, Layers, Lock, Settings, Shield, Upload, User, Users } from "lucide-react"

export const SETTINGS_TAB_CLASS = "shrink-0 gap-2 rounded-lg px-3.5 py-2 text-sm font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"

export function SettingsPage({ onUploadRoutine, tab, onTabChange }: {
  onUploadRoutine: () => void; tab: string; onTabChange: (tab: string) => void
}) {
  const { user, pagePerms, setPagePerms, featurePerms, setFeaturePerms } = useUserCtx()
  const isOwner = isOwnerLike(user.role)
  const canManageTeams = isOwnerLike(user.role) || user.role === "team-manager"

  return (
    <div className="space-y-5 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Settings</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Manage your profile, teams, accounts, and organization access
        </p>
      </div>

      {/* Top section: name view with profile details */}
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-r from-primary/15 via-primary/5 to-transparent p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Avatar className="w-16 h-16 ring-4 ring-card shrink-0">
              <AvatarFallback className="text-xl bg-primary text-primary-foreground font-semibold">{user.initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-foreground truncate">{user.name}</h2>
                <Badge variant="outline" className="text-xs font-medium">{roleLabel(user.role)}</Badge>
              </div>
              <p className="text-xs text-muted-foreground font-mono truncate">{user.email}</p>
              <p className="text-[11px] text-muted-foreground/80 flex items-center gap-1">
                <Lock size={11} /> Role is assigned by the organization. Your sign-in email is managed by your account.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:w-64 shrink-0">
              <div className="rounded-lg border border-border bg-card/80 p-2.5">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Team</p>
                <p className="text-xs font-semibold text-foreground truncate">{user.team || "—"}</p>
              </div>
              <div className="rounded-lg border border-border bg-card/80 p-2.5">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Subteam</p>
                <p className="text-xs font-semibold text-foreground truncate">{user.subteam || (user.role === "team-manager" ? "All subteams" : "—")}</p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Tabs value={tab} onValueChange={onTabChange} className="space-y-4">
        <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1.5 shadow-sm">
          <TabsTrigger value="profile" className={SETTINGS_TAB_CLASS}>
            <User size={15} /><span>Profile</span>
          </TabsTrigger>
          {canManageTeams && (
            <TabsTrigger value="teams" className={SETTINGS_TAB_CLASS}>
              <Layers size={15} /><span>Teams &amp; Subteams</span>
            </TabsTrigger>
          )}
          {isOwner && (
            <TabsTrigger value="owners" className={SETTINGS_TAB_CLASS}>
              <Users size={15} /><span>Owner Accounts</span>
            </TabsTrigger>
          )}
          {isOwner && (
            <TabsTrigger value="access" className={SETTINGS_TAB_CLASS}>
              <Shield size={15} /><span>Access Control</span>
            </TabsTrigger>
          )}
          {isOwner && (
            <TabsTrigger value="semester" className={SETTINGS_TAB_CLASS}>
              <Calendar size={15} /><span>Semester</span>
            </TabsTrigger>
          )}
          <TabsTrigger value="routine" className={SETTINGS_TAB_CLASS}>
            <Upload size={15} /><span>{user.role === "member" ? "My Schedule" : "Routine Upload"}</span>
          </TabsTrigger>
          <TabsTrigger value="account" className={SETTINGS_TAB_CLASS}>
            <Settings size={15} /><span>Account</span>
          </TabsTrigger>
        </TabsList>

        <div className="min-w-0 w-full">
            {/* Profile Tab — Available to all users */}
            <ProfileTab />

        <SemesterTab />

        {/* Owner Accounts — Org Owner / Developer only */}
        {isOwner && (
          <TabsContent value="owners" className="mt-4 space-y-4">
            <OrganizationOwnersCard />
          </TabsContent>
        )}

        <AccessControlTab />

        {/* Teams — Org Owner, Developer and Team Manager */}
        {(isOwner || user.role === "team-manager") && (
          <TeamsTab user={user} />
        )}

        {/* Routine Upload — all roles */}
        <TabsContent value="routine" className="mt-4">
          <RoutineTab onUploadRoutine={onUploadRoutine} />
        </TabsContent>

            {/* Account Tab */}
            <AccountTab />
        </div>
      </Tabs>
    </div>
  )
}
