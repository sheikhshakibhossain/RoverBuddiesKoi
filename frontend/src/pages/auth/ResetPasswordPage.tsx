import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react"
import { neonResetPassword } from "@/lib/neon-auth"

export const RESET_PASSWORD_PATH = "/reset-password"

export function isResetPasswordRoute(pathname: string): boolean {
  return pathname === RESET_PASSWORD_PATH || pathname.startsWith(`${RESET_PASSWORD_PATH}/`)
}

export function ResetPasswordPage({ onDone }: { onDone: () => void }) {
  const params = new URLSearchParams(window.location.search)
  const token = params.get("token")
  const linkError = params.get("error")

  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(
    linkError === "INVALID_TOKEN" ? "This link has expired. Please request a new one." : null
  )
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!token) {
      setError("Missing reset token. Open the link from your email, or request a new one.")
      return
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.")
      return
    }
    if (password !== confirm) {
      setError("Passwords do not match.")
      return
    }

    setBusy(true)
    try {
      const { error: authError } = await neonResetPassword(token, password)
      if (authError) throw new Error(authError.message || "Could not set your password.")
      setSuccess(true)
    } catch (err: any) {
      setError(err?.message || "Could not set your password. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-lg space-y-5">
        <div className="mx-auto w-14 h-14 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center">
          {success ? <CheckCircle2 size={26} className="text-primary" /> : <LockKeyhole size={24} className="text-primary" />}
        </div>

        <div className="text-center space-y-1.5">
          <h1 className="text-xl font-bold text-foreground">
            {success ? "Password ready" : "Set your password"}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {success
              ? "Your password has been saved. You can now sign in with your email and password — Google sign-in keeps working too."
              : "Choose a password for your account. After this you can sign in with email and password as well as Google."}
          </p>
        </div>

        {success ? (
          <Button onClick={onDone} className="w-full h-10 rounded-lg text-sm font-medium">
            Continue <ArrowLeft size={14} className="ml-1 rotate-180" />
          </Button>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reset-password" className="text-xs font-semibold text-foreground">
                New password <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <Input
                  id="reset-password"
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  className="h-10 pr-10 text-sm"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShow(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reset-confirm" className="text-xs font-semibold text-foreground">
                Confirm password <span className="text-destructive">*</span>
              </label>
              <Input
                id="reset-confirm"
                type={show ? "text" : "password"}
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="Repeat your password"
                autoComplete="new-password"
                className="h-10 text-sm"
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium text-center">
                {error}
              </div>
            )}

            <Button type="submit" disabled={busy || !token} className="w-full h-10 rounded-lg text-sm font-semibold">
              {busy ? <><Loader2 size={15} className="animate-spin mr-1.5" /> Saving...</> : "Save password"}
            </Button>
          </form>
        )}

        <button
          type="button"
          onClick={onDone}
          className="w-full flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft size={13} /> Back to site
        </button>
      </div>
    </div>
  )
}

export default ResetPasswordPage
