import { AppRoutes } from "@/routes/AppRoutes"
import { useState, useEffect } from "react"
import { RoutineUploadDialog } from "@/components/dialogs/RoutineUploadDialog"
import { Sidebar } from "@/components/layout/Sidebar"
import { TopBar } from "@/components/layout/TopBar"
import { MemberDialog } from "@/components/member/MemberDialog"
import { ProfileNavContext } from "@/components/member/ProfileNavContext"
import { DEFAULT_FEATURE_PERMS, DEFAULT_PAGE_PERMS, NavPage } from "@/routes/navigation"
import { Member } from "@/types/app"
import { AuthPage } from "@/Auth"
import { LandingPage } from "@/LandingPage"
import { TeamChatWidget } from "@/components/chat/TeamChatWidget"
import { AuthCallbackPage, isAuthCallbackRoute } from "@/pages/auth/AuthCallbackPage"
import ResetPasswordPage, { isResetPasswordRoute } from "@/pages/auth/ResetPasswordPage"
import { TooltipProvider } from "@/components/ui/tooltip"
import { authApi } from "@/lib/api"
import { clearNeonAccessToken, exchangeSessionVerifier, getNeonSessionUser, getSessionVerifier, isSignedOut, neonSignOut } from "@/lib/neon-auth"
import { clearCache } from "@/lib/query-cache"
import { AppUser, UserContext, normalizeRole } from "@/lib/user-context"
import { Toaster } from "@/components/ui/toaster"
import { ArrowLeft, Ban, Clock, Loader2 } from "lucide-react"

export default function App() {
  const [user, setUser] = useState<AppUser | null>(() => {
    const saved = localStorage.getItem("userSession")
    if (!saved) return null
    try {
      return JSON.parse(saved)
    } catch {
      return null
    }
  })
  const [showAuth, setShowAuth] = useState<"login" | "register" | null>(null)
  const [resumeUser, setResumeUser] = useState<any | null>(null)
  // While the session check runs we show a skeleton (not the landing page),
  // so Google sign-in never flashes the home page before the dashboard.
  const [authReady, setAuthReady] = useState<boolean>(() => isSignedOut() || !!localStorage.getItem("userSession"))
  // Banned accounts get a dedicated screen (set by the API layer on a 403
  // "blocked" response, persisted across reloads).
  const [banned, setBanned] = useState<boolean>(() => localStorage.getItem("rb_banned") === "1")
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    const onBlocked = () => setBanned(true)
    window.addEventListener("rb:account-blocked", onBlocked)
    return () => window.removeEventListener("rb:account-blocked", onBlocked)
  }, [])
  const [page, setPage] = useState<NavPage>(() => (localStorage.getItem("activePage") as NavPage) || "dashboard")
  const [routineOpen, setRoutineOpen] = useState(false)
  const [routineVersion, setRoutineVersion] = useState(0)
  const [settingsTab, setSettingsTab] = useState("profile")
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [chatMember, setChatMember] = useState<Member | null>(null)
  const [pagePerms, setPagePerms] = useState<Record<string, string[]>>(DEFAULT_PAGE_PERMS)
  const [profileMemberId, setProfileMemberId] = useState<string | null>(null)
  const openMemberProfile = (memberId: string) => {
    setProfileMemberId(memberId)
    setPage("member-profile")
  }
  const [featurePerms, setFeaturePerms] = useState<Record<string, string[]>>(DEFAULT_FEATURE_PERMS)

  useEffect(() => {
    localStorage.setItem("activePage", page)
  }, [page])

  // Auth callback route (/auth/success, e.g. after Google OAuth): the path is
  // tracked in state (not read live from window) so leaving the route always
  // re-renders. Once resolved — dashboard when signed in, registration for
  // new users, home only when the session genuinely did not verify.
  const [callbackPath, setCallbackPath] = useState(() => (typeof window !== "undefined" ? window.location.pathname : "/"))
  const onCallbackRoute = isAuthCallbackRoute(callbackPath)
  // Password reset links land here with ?token=... — render the reset screen
  // for both signed-in and signed-out visitors, before any app gate.
  const [resetPath, setResetPath] = useState(() => (typeof window !== "undefined" ? window.location.pathname : "/"))
  const onResetPasswordRoute = isResetPasswordRoute(resetPath)
  const leavePasswordReset = () => {
    // Password changes may revoke the old session — start clean so the app
    // re-checks the Neon session instead of using a stale cached profile.
    localStorage.removeItem("userSession")
    window.history.replaceState(window.history.state, "", "/")
    setResetPath("/")
    window.location.reload()
  }
  useEffect(() => {
    if (!onCallbackRoute) return
    if (user || resumeUser || authReady) {
      window.history.replaceState(window.history.state, "", "/")
      setCallbackPath("/")
    }
  }, [onCallbackRoute, user, resumeUser, authReady])

  useEffect(() => {
    // Clear all stale caches on fresh load
    try { sessionStorage.clear() } catch {}
    try {
      const keep = ["userSession", "activePage", "cacheVersion", "signedOut", "rb_banned"]
      const keys = Object.keys(localStorage)
      for (const k of keys) {
        if (!keep.includes(k)) localStorage.removeItem(k)
      }
    } catch {}
    if (isSignedOut()) {
      setAuthReady(true)
      return
    }

    const applyProfile = (u: any) => {
      if (u.onboardingCompleted === false) {
        // New or interrupted setup: resume profile registration instead of dashboard
        localStorage.removeItem("userSession")
        setUser(null)
        setResumeUser(u)
        return
      }
      // Token is still valid — refresh cached profile
      const updatedUser: AppUser = {
        id: u.id,
        name: u.name || "",
        email: u.email || "",
        initials: u.initials || "",
        role: normalizeRole(u.role),
        team: u.team || "",
        subteam: u.subteam || "",
        batch: u.batch || "",
        whatsapp: u.whatsapp || "",
        approvalStatus: u.approvalStatus || "APPROVED",
      }
      setUser(updatedUser)
      localStorage.setItem("userSession", JSON.stringify(updatedUser))
    }

    const restore = async () => {
      try {
        if (localStorage.getItem("userSession")) {
          // Returning user with a cached profile: refresh it (and log out if truly expired).
          try {
            applyProfile(await authApi.getMe())
          } catch (err: any) {
            // Only log out on a real 401 Unauthorized.
            // Network errors, CORS, or backend being slow should NOT log the user out.
            if (err?.status === 401 || err?.status === 403) {
              localStorage.removeItem("userSession")
              setUser(null)
            }
            // Otherwise: keep the cached session — user stays logged in
          }
          return
        }

        // No cached profile. Right after Google sign-in the browser is redirected
        // back here with ?neon_auth_session_verifier=… — exchange it for a session
        // first (required, otherwise /token and /api/auth/me return 401), then
        // enter the app automatically. A plain existing session works too.
        // Logged-out visitors just stay on the home page (no noisy 401 calls).
        const enterWithSession = async () => {
          try {
            applyProfile(await authApi.getMe())
          } catch {
            // Session could not be exchanged for a profile — stay signed out.
            clearNeonAccessToken()
          }
        }
        // A verifier exchange can fail even when the session cookie is already
        // set, so always fall back to the session check.
        if (getSessionVerifier()) await exchangeSessionVerifier().catch(() => false)
        const sessionUser = await getNeonSessionUser().catch(() => null)
        if (sessionUser) await enterWithSession()
      } finally {
        // Skeleton is only shown while this check runs; afterwards the real
        // screen renders: dashboard (valid), registration (new), home (guest).
        setAuthReady(true)
      }
    }

    restore()
  }, [])

  const handleLogin = (u: AppUser) => {
    clearCache()
    setUser(u)
    localStorage.setItem("userSession", JSON.stringify(u))
    setShowAuth(null)
    setResumeUser(null)
    const savedPage = localStorage.getItem("activePage") as NavPage
    if (savedPage) {
      setPage(savedPage)
    } else {
      setPage("dashboard")
    }
  }

  const updateUser = (updatedFields: Partial<AppUser>) => {
    setUser(prev => {
      if (!prev) return prev
      const next = { ...prev, ...updatedFields }
      localStorage.setItem("userSession", JSON.stringify(next))
      return next
    })
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      await authApi.logout()
    } catch {
      // Local sign-out still proceeds; the signed-out flag stops auto sign-in on reload
    }
    localStorage.removeItem("userSession")
    localStorage.removeItem("rb_banned")
    localStorage.removeItem("activePage")
    sessionStorage.removeItem("dismissed_whatsapp_prompt")
    clearCache()
    setUser(null)
    setPage("dashboard")
    setSigningOut(false)
  }

  // While the session check is running, show a dashboard-shaped skeleton
  // instead of flashing the landing page (e.g. after Google sign-in redirect).
  // Banned accounts: dedicated screen, no dashboard, no auth pages.
  if (banned) {
    return (
      <TooltipProvider>
        <div className="min-h-screen bg-background flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-destructive/30 bg-card p-8 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-destructive/10 border border-destructive/30 flex items-center justify-center">
              <Ban size={26} className="text-destructive" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">Access Blocked</h1>
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                Your account has been blocked by a manager and you cannot use
                RoverBuddies right now. Please contact your team manager or an
                organization owner if you believe this is a mistake.
              </p>
            </div>
            <button
              onClick={() => {
                localStorage.removeItem("rb_banned")
                localStorage.removeItem("userSession")
                neonSignOut().finally(() => window.location.reload())
              }}
              className="w-full h-10 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
            >
              Sign out and go to home
            </button>
          </div>
        </div>
      </TooltipProvider>
    )
  }

  // Password reset / password setup link from the email. This is shown before
  // the auth gates so a signed-out visitor can set a password too.
  if (onResetPasswordRoute) {
    return (
      <TooltipProvider>
        <ResetPasswordPage onDone={leavePasswordReset} />
      </TooltipProvider>
    )
  }

  // Auth callback route: keep the fake-dashboard skeleton until verification
  // completes — never the landing page. The effect above then moves to "/".
  if (onCallbackRoute && !user && !resumeUser) {
    return (
      <TooltipProvider>
        <AuthCallbackPage />
      </TooltipProvider>
    )
  }

  if (!authReady) {
    return (
      <TooltipProvider>
        <DashboardSkeleton />
      </TooltipProvider>
    )
  }

  if (user && (user.approvalStatus || "APPROVED") !== "APPROVED") {
    return (
      <TooltipProvider>
        <div className="min-h-screen bg-background flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-border bg-card p-8 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-warning/10 border border-warning/30 flex items-center justify-center">
              <Clock size={26} className="text-warning" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">Approval Pending</h1>
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                Your account is awaiting approval from a manager. You will be able to access the dashboard once approved.
              </p>
            </div>
            <button
              onClick={() => {
                localStorage.removeItem("userSession")
                neonSignOut().finally(() => window.location.reload())
              }}
              className="w-full h-10 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
            >
              Sign out
            </button>
          </div>
        </div>
      </TooltipProvider>
    )
  }

  if (!user) {
    if (!showAuth && !resumeUser) {
      return (
        <TooltipProvider>
          <LandingPage
            onGetStarted={() => setShowAuth("register")}
            onLogin={() => setShowAuth("login")}
          />
        </TooltipProvider>
      )
    }

    return (
      <TooltipProvider>
        <div className="relative">
          {/* Back button overlaying auth page (top-right, clear of the brand header) */}
          {!resumeUser && (
            <button
              onClick={() => setShowAuth(null)}
              className="absolute top-6 right-6 z-50 flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary/50 border border-border text-xs text-foreground hover:bg-secondary transition-colors"
            >
              <ArrowLeft size={14} /> Back to Home
            </button>
          )}
          <AuthPage onLogin={handleLogin} initialTab={showAuth ?? "login"} resumeUser={resumeUser} />
        </div>
      </TooltipProvider>
    )
  }

  const pageContent = () => (
    <AppRoutes
      page={page}
      onNavigate={setPage}
      onUploadRoutine={() => setRoutineOpen(true)}
      settingsTab={settingsTab}
      onSettingsTabChange={setSettingsTab}
      profileMemberId={profileMemberId}
    />
  )

  return (
    <UserContext.Provider value={{ user, setUser, updateUser, pagePerms, setPagePerms, featurePerms, setFeaturePerms }}>
      <ProfileNavContext.Provider value={openMemberProfile}>
      <TooltipProvider>
        <div className="min-h-screen flex bg-background">
          <Sidebar page={page} setPage={setPage} mobileOpen={mobileMenuOpen} setMobileOpen={setMobileMenuOpen} />
          <div className="flex-1 ml-0 md:ml-56 flex flex-col min-h-screen w-full max-w-full overflow-x-hidden pt-14">
            <TopBar
              page={page}
              onSignOut={handleSignOut}
              onOpenProfile={() => { setSettingsTab("profile"); setPage("settings") }}
              onToggleMobileMenu={() => setMobileMenuOpen(o => !o)}
              routineVersion={routineVersion}
              onUploadRoutine={() => setRoutineOpen(true)}
              onNavigate={setPage}
            />
            <main className="flex-1 p-3 sm:p-6 max-w-full overflow-x-hidden">
              {pageContent()}
            </main>
          </div>
        </div>

        <MemberDialog
          member={chatMember}
          open={!!chatMember}
          onOpenChange={o => !o && setChatMember(null)}
        />
        <TeamChatWidget />

        <RoutineUploadDialog
          open={routineOpen}
          onOpenChange={setRoutineOpen}
          onSuccess={() => setRoutineVersion(version => version + 1)}
        />

        <Toaster />

        {signingOut && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/60 backdrop-blur-sm">
            <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-lg">
              <Loader2 size={18} className="animate-spin text-primary" />
              <span className="text-sm font-medium text-foreground">Logging out…</span>
            </div>
          </div>
        )}
      </TooltipProvider>
      </ProfileNavContext.Provider>
    </UserContext.Provider>
  )
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="h-14 border-b border-border flex items-center gap-3 px-4 sm:px-6">
        <div className="w-7 h-7 rounded-lg bg-muted animate-pulse" />
        <div className="h-4 w-32 rounded bg-muted animate-pulse" />
        <div className="ml-auto h-8 w-24 rounded-lg bg-muted animate-pulse" />
      </div>
      <div className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 space-y-5">
        <div className="h-24 rounded-2xl bg-muted/60 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-muted/60 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-muted/60 animate-pulse" />
        <p className="text-center text-xs text-muted-foreground animate-pulse">
          Loading your dashboard…
        </p>
      </div>
    </div>
  )
}
