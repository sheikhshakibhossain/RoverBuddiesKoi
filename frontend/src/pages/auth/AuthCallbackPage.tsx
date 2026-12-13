import { Building2, Loader2 } from "lucide-react"

// Fake dashboard shown after sign-in (e.g. Google OAuth redirect to
// /auth/success) while the app verifies the session/profile in the
// background. It never flashes the landing page: on success the real
// dashboard replaces it, new users go to registration, guests to home.
export function AuthCallbackPage() {
  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar skeleton */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-border bg-sidebar">
        <div className="h-14 flex items-center gap-3 px-4 border-b border-sidebar-border">
          <div className="w-7 h-7 rounded-lg bg-primary/70 animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-3 w-24 rounded bg-muted animate-pulse" />
            <div className="h-2.5 w-16 rounded bg-muted animate-pulse" />
          </div>
        </div>
        <div className="p-3 space-y-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-9 rounded-md bg-muted/60 animate-pulse" style={{ width: `${88 - i * 6}%` }} />
          ))}
        </div>
      </aside>

      {/* Main skeleton */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-14 border-b border-border flex items-center gap-3 px-4 sm:px-6">
          <div className="h-4 w-40 rounded bg-muted animate-pulse" />
          <div className="ml-auto flex items-center gap-2">
            <div className="h-8 w-20 rounded-lg bg-muted animate-pulse" />
            <div className="h-8 w-8 rounded-full bg-muted animate-pulse" />
          </div>
        </div>
        <div className="flex-1 p-4 sm:p-6 space-y-5 max-w-6xl w-full mx-auto">
          <div className="h-24 rounded-2xl bg-muted/60 animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-muted/60 animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-muted/60 animate-pulse" />
          <div className="flex items-center justify-center gap-2.5 pt-2">
            <Loader2 size={16} className="animate-spin text-primary" />
            <p className="text-sm text-muted-foreground animate-pulse">
              Verifying your sign-in and loading your dashboard…
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export const AUTH_CALLBACK_PATH = "/auth/success"

export function isAuthCallbackRoute(pathname: string): boolean {
  return pathname === AUTH_CALLBACK_PATH || pathname.startsWith(`${AUTH_CALLBACK_PATH}/`)
}
