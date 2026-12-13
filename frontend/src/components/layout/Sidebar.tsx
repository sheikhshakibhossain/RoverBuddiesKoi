import { ALL_NAV, NavPage } from "@/routes/navigation"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { ScrollArea } from "@/components/ui/scroll-area"
import { canViewScheduler, useUserCtx } from "@/lib/user-context"
import { cn } from "@/lib/utils"
import { Building2, Calendar, Layers, Shield, Upload, X } from "lucide-react"

export function Sidebar({ page, setPage, mobileOpen, setMobileOpen }: {
  page: NavPage;
  setPage: (p: NavPage) => void;
  mobileOpen: boolean;
  setMobileOpen: (o: boolean) => void;
}) {
  const { user, pagePerms } = useUserCtx()
  const nav = ALL_NAV.filter(n => (pagePerms[user.role] ?? []).includes(n.id) && (n.id !== "meeting-planner" || canViewScheduler(user.role)))

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 w-56 flex flex-col bg-sidebar border-r border-sidebar-border transition-transform duration-200 ease-in-out md:translate-x-0",
        mobileOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="h-14 flex items-center justify-between px-4 border-b border-sidebar-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center shrink-0">
              <Building2 size={13} className="text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-sidebar-foreground leading-none">RoverBuddies</p>
              <p className="text-[10px] font-mono text-sidebar-muted-foreground mt-0.5">CAIR Lab</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7 md:hidden" onClick={() => setMobileOpen(false)}>
            <X size={15} />
          </Button>
        </div>

        <ScrollArea className="flex-1 py-3">
          <nav className="px-3 space-y-0.5">
            <p className="px-2 mb-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted-foreground">
              Navigation
            </p>
            {nav.map(({ id, label, icon }) => (
              <button
                key={id}
                onClick={() => {
                  setPage(id)
                  setMobileOpen(false)
                }}
                className={cn(
                  "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-sm font-medium transition-colors text-left",
                  page === id
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-muted hover:text-sidebar-foreground"
                )}
              >
                {icon} {label}
              </button>
            ))}
          </nav>

          <div className="px-3 mt-4">
            <p className="px-2 mb-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted-foreground">Your Scope</p>
            <div className="px-2 space-y-1 text-xs text-sidebar-muted-foreground">
              {user.role === "org-owner" || user.role === "dev"
                ? <div className="flex items-center gap-1.5"><Shield size={10} />All teams</div>
                : <div className="flex items-center gap-1.5"><Shield size={10} />{user.team}</div>
              }
              {(user.role === "subteam-manager" || user.role === "member") && (
                <div className="flex items-center gap-1.5"><Layers size={10} />{user.subteam}</div>
              )}
            </div>
          </div>
        </ScrollArea>

        <div className="px-3 pb-4 shrink-0">
          <div className="rounded-lg bg-sidebar-muted border border-sidebar-border p-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              <Calendar size={11} className="text-sidebar-muted-foreground" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-sidebar-muted-foreground">Semester</span>
            </div>
            <p className="text-sm font-semibold text-sidebar-foreground">Fall 2026</p>
            <div className="mt-2.5 space-y-1">
              <div className="flex justify-between text-[10px] text-sidebar-muted-foreground">
                <span>Upload deadline</span><span>Sep 10</span>
              </div>
              <Progress value={62} className="h-1 bg-sidebar-border" indicatorClassName="bg-primary" />
            </div>
          </div>
        </div>
      </aside>
    </>
  )
}
