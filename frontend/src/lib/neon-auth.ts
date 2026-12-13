// Neon Managed Better Auth client. Credentials, sessions, OTP verification and Google OAuth live in Neon.
const NEON_AUTH_URL = ((import.meta.env.VITE_NEON_AUTH_URL as string | undefined) || "").trim().replace(/\/$/, "")

export const isNeonAuthConfigured = Boolean(NEON_AUTH_URL)

export type NeonAuthError = { message: string; code?: string }

type NeonResult<T> = { data: T | null; error: NeonAuthError | null }

type NeonUser = { id: string; name: string; email: string; emailVerified: boolean }

let cachedToken: { value: string; exp: number } | null = null

// Set on explicit sign-out so a lingering Neon session cookie does not sign the user back in on reload.
export const SIGNED_OUT_KEY = "signedOut"

export function isSignedOut(): boolean {
  return localStorage.getItem(SIGNED_OUT_KEY) === "1"
}

function clearSignedOutFlag() {
  localStorage.removeItem(SIGNED_OUT_KEY)
}

function decodeJwtExp(token: string): number {
  try {
    const payloadPart = token.split(".")[1]
    if (!payloadPart) return 0
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/")
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { exp?: number }
    return Number(payload.exp) || 0
  } catch {
    return 0
  }
}

async function neonRequest<T>(path: string, body?: unknown): Promise<NeonResult<T>> {
  if (!NEON_AUTH_URL) {
    return {
      data: null,
      error: { message: "Sign-in is not configured yet. Add VITE_NEON_AUTH_URL to the frontend environment." },
    }
  }

  let res: Response
  try {
    res = await fetch(`${NEON_AUTH_URL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      credentials: "include",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    return { data: null, error: { message: "Could not reach the sign-in service. Check your connection and try again." } }
  }

  const json = (await res.json().catch(() => ({}))) as { message?: string; code?: string }
  if (!res.ok) {
    return { data: null, error: { message: json.message || "Something went wrong. Please try again.", code: json.code } }
  }
  return { data: json as T, error: null }
}

export function clearNeonAccessToken() {
  cachedToken = null
}

// Returns the Neon-issued JWT for the current browser session, or null when signed out.
export async function getNeonAccessToken(force = false): Promise<string | null> {
  const nowSeconds = Date.now() / 1000
  if (!force && cachedToken && cachedToken.exp - 60 > nowSeconds) return cachedToken.value

  const { data } = await neonRequest<{ token?: string }>("/token")
  if (!data?.token) {
    cachedToken = null
    return null
  }
  cachedToken = { value: data.token, exp: decodeJwtExp(data.token) }
  return cachedToken.value
}

export async function getNeonSessionUser(): Promise<NeonUser | null> {
  const { data } = await neonRequest<{ user?: NeonUser } | null>("/get-session")
  return data?.user ?? null
}

// ─── OAuth return: Neon redirects back with ?neon_auth_session_verifier=… ───
// The session is only finalized if that verifier is sent back on the
// /get-session request (same as the official SDK does). Just calling
// /get-session without it returns no session, so /token and the API 401.

export const SESSION_VERIFIER_PARAM = "neon_auth_session_verifier"

export function getSessionVerifier(): string | null {
  if (typeof window === "undefined") return null
  return new URLSearchParams(window.location.search).get(SESSION_VERIFIER_PARAM)
}

export function clearSessionVerifierFromUrl() {
  if (typeof window === "undefined") return
  const url = new URL(window.location.href)
  if (!url.searchParams.has(SESSION_VERIFIER_PARAM)) return
  url.searchParams.delete(SESSION_VERIFIER_PARAM)
  window.history.replaceState(window.history.state, "", url.href)
}

// Exchanges the verifier for a real session (sets cookies on the Neon domain).
// Returns true when a session was established.
export async function exchangeSessionVerifier(): Promise<boolean> {
  const verifier = getSessionVerifier()
  if (!verifier) return false
  const { data, error } = await neonRequest<{ session?: unknown; user?: NeonUser } | null>(
    `/get-session?${SESSION_VERIFIER_PARAM}=${encodeURIComponent(verifier)}`
  )
  if (error || !data?.session) return false
  clearSessionVerifierFromUrl()
  clearNeonAccessToken()
  return true
}

export async function neonSignUp(input: { name: string; email: string; password: string }) {
  clearNeonAccessToken()
  clearSignedOutFlag()
  return neonRequest<{ user?: NeonUser }>("/sign-up/email", input)
}

export async function neonSignIn(input: { email: string; password: string }) {
  clearNeonAccessToken()
  clearSignedOutFlag()
  return neonRequest<{ user?: NeonUser }>("/sign-in/email", input)
}

export async function neonSendVerificationOtp(email: string) {
  return neonRequest<{ success?: boolean }>("/email-otp/send-verification-otp", {
    email,
    type: "email-verification",
  })
}

export async function neonVerifyEmailOtp(email: string, otp: string) {
  clearNeonAccessToken()
  clearSignedOutFlag()
  return neonRequest<{ status?: boolean }>("/email-otp/verify-email", { email, otp })
}

// Starts Google OAuth. Neon redirects the browser back to callbackURL once the session exists.
export async function neonSignInWithGoogle(callbackURL: string) {
  clearSignedOutFlag()
  const { data, error } = await neonRequest<{ url?: string }>("/sign-in/social", {
    provider: "google",
    callbackURL,
  })
  if (error || !data?.url) {
    return { error: error || { message: "Could not start Google sign-in. Please try again." } }
  }
  window.location.href = data.url
  return { error: null }
}

export async function neonSignOut() {
  clearNeonAccessToken()
  localStorage.setItem(SIGNED_OUT_KEY, "1")
  await neonRequest("/sign-out", {})
}

// Neon Auth's /set-password endpoint is SERVER_ONLY (not reachable over HTTP),
// but its password-reset flow creates a credential account when one does not
// exist. That is the supported way for a Google-only user to add a password
// under the same email, so they can also sign in with email + password.
export async function neonRequestPasswordReset(email: string, redirectTo?: string) {
  const callback = redirectTo ||
    (typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined)
  return neonRequest<{ status?: boolean; message?: string }>("/request-password-reset", {
    email,
    ...(callback ? { redirectTo: callback } : {}),
  })
}

export async function neonResetPassword(token: string, newPassword: string) {
  return neonRequest<{ status?: boolean }>("/reset-password", { token, newPassword })
}

type NeonAccount = { id: string; providerId: string }

// A "credential" account means this email already has a password. Google-only
// users only have a "google" account, so they get the one-time setup flow.
export async function neonHasPassword(): Promise<boolean> {
  const { data, error } = await neonRequest<NeonAccount[]>("/list-accounts")
  if (error || !Array.isArray(data)) return false
  return data.some(account => account.providerId === "credential")
}

// Requires the current password — Neon rejects this for Google-only accounts,
// which is why those use the emailed setup/reset link instead.
export async function neonChangePassword(currentPassword: string, newPassword: string) {
  return neonRequest<{ status?: boolean }>("/change-password", {
    currentPassword,
    newPassword,
    revokeOtherSessions: true,
  })
}

// Used when a user abandons a half-finished onboarding (closes the tab or
// navigates away from the team-profile page). keepalive lets the sign-out
// request finish while the page is being torn down, and the signedOut flag
// on its own stops the next visit from auto-signing back in.
export function neonSignOutOnUnload() {
  clearNeonAccessToken()
  localStorage.setItem(SIGNED_OUT_KEY, "1")
  if (!NEON_AUTH_URL) return
  try {
    void fetch(`${NEON_AUTH_URL}/sign-out`, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => {})
  } catch {
    // During unload there is nothing else to do — the local flag still wins.
  }
}
