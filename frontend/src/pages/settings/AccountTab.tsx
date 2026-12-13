import { useEffect, useState, type FormEvent } from "react"
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { TabsContent } from "@/components/ui/tabs"
import { authApi } from "@/lib/api"
import { neonChangePassword, neonHasPassword, neonRequestPasswordReset } from "@/lib/neon-auth"
import { useUserCtx } from "@/lib/user-context"

type PasswordMode = "loading" | "setup" | "update"

function PasswordField({ id, label, value, onChange, placeholder, show, onToggle, autoComplete }: {
  id: string; label: string; value: string; onChange: (value: string) => void
  placeholder: string; show: boolean; onToggle: () => void; autoComplete: string
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-foreground">{label}</label>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className="h-10 pr-10 text-sm"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={onToggle}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    </div>
  )
}

export function AccountTab() {
  const { user } = useUserCtx()
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)

  const [passwordMode, setPasswordMode] = useState<PasswordMode>("loading")
  useEffect(() => {
    let alive = true
    void neonHasPassword().then(has => {
      if (alive) setPasswordMode(has ? "update" : "setup")
    })
    return () => { alive = false }
  }, [])

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPasswords, setShowPasswords] = useState(false)
  const [changing, setChanging] = useState(false)
  const [changeError, setChangeError] = useState<string | null>(null)
  const [changeSuccess, setChangeSuccess] = useState(false)

  const [sendingLink, setSendingLink] = useState(false)
  const [linkSent, setLinkSent] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault()
    setChangeError(null)
    setChangeSuccess(false)
    if (!currentPassword) {
      setChangeError("Enter your current password.")
      return
    }
    if (newPassword.length < 8) {
      setChangeError("New password must be at least 8 characters.")
      return
    }
    if (newPassword !== confirmPassword) {
      setChangeError("New passwords do not match.")
      return
    }

    setChanging(true)
    try {
      const { error } = await neonChangePassword(currentPassword, newPassword)
      if (error) throw new Error(error.message || "Could not update your password.")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setChangeSuccess(true)
    } catch (err: any) {
      setChangeError(err?.message || "Could not update your password. Please try again.")
    } finally {
      setChanging(false)
    }
  }

  const handleSendPasswordLink = async () => {
    setSendingLink(true)
    setLinkSent(false)
    setLinkError(null)
    try {
      const { error } = await neonRequestPasswordReset(user.email)
      if (error) throw new Error(error.message || "Could not send the link.")
      setLinkSent(true)
    } catch (err: any) {
      setLinkError(err?.message || "Could not send the link. Please try again.")
    } finally {
      setSendingLink(false)
    }
  }

  const handleDelete = async () => {
    setLoading(true)
    try {
      await authApi.deleteAccount()
      window.location.reload()
    } catch (e) {
      alert("Failed to delete account.")
      setLoading(false)
    }
  }

  return (
    <TabsContent value="account" className="mt-4">
      <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><KeyRound size={16} className="text-primary" /> Password &amp; Sign-in</CardTitle>
          <CardDescription>
            {passwordMode === "update"
              ? "Update the password for this email, or reset it by email if you have forgotten it. Google sign-in keeps working either way."
              : "Add a password to the account linked to your email — even if you first joined with Google. Google sign-in will keep working, and you can also use email + password."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {passwordMode === "loading" && (
            <div className="flex items-center gap-2 p-4 border border-border rounded-lg bg-muted/30 text-xs text-muted-foreground">
              <Loader2 size={14} className="animate-spin" /> Checking your sign-in methods...
            </div>
          )}

          {passwordMode === "setup" && (
            <div className="flex items-center justify-between p-4 border border-border rounded-lg bg-muted/30">
              <div>
                <h4 className="text-sm font-semibold text-foreground">Set password</h4>
                <p className="text-xs text-muted-foreground mt-1">
                  You don&apos;t have a password yet. We&apos;ll email a secure setup link to <strong className="text-foreground">{user.email}</strong>.
                </p>
              </div>
              <Button onClick={handleSendPasswordLink} disabled={sendingLink} size="sm" className="shrink-0">
                {sendingLink ? <><Loader2 size={13} className="animate-spin mr-1" /> Sending...</> : "Send setup link"}
              </Button>
            </div>
          )}

          {passwordMode === "update" && (
            <form onSubmit={handleUpdatePassword} className="space-y-3 p-4 border border-border rounded-lg bg-muted/30">
              <div className="grid sm:grid-cols-3 gap-3">
                <PasswordField
                  id="current-password"
                  label="Current password"
                  value={currentPassword}
                  onChange={setCurrentPassword}
                  placeholder="Your current password"
                  show={showPasswords}
                  onToggle={() => setShowPasswords(v => !v)}
                  autoComplete="current-password"
                />
                <PasswordField
                  id="new-password"
                  label="New password"
                  value={newPassword}
                  onChange={setNewPassword}
                  placeholder="At least 8 characters"
                  show={showPasswords}
                  onToggle={() => setShowPasswords(v => !v)}
                  autoComplete="new-password"
                />
                <PasswordField
                  id="confirm-password"
                  label="Confirm new password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  placeholder="Repeat new password"
                  show={showPasswords}
                  onToggle={() => setShowPasswords(v => !v)}
                  autoComplete="new-password"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" disabled={changing} size="sm">
                  {changing ? <><Loader2 size={13} className="animate-spin mr-1" /> Updating...</> : "Update password"}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleSendPasswordLink} disabled={sendingLink}>
                  {sendingLink ? <><Loader2 size={13} className="animate-spin mr-1" /> Sending...</> : "Reset via email"}
                </Button>
                <span className="text-[11px] text-muted-foreground">Updating signs out your other devices.</span>
              </div>
              {changeSuccess && (
                <div className="flex items-center gap-1.5 p-2.5 rounded-lg border border-success/30 bg-success/10 text-success text-xs font-medium">
                  <CheckCircle2 size={14} /> Password updated successfully.
                </div>
              )}
              {changeError && (
                <div className="p-2.5 rounded-lg border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium">
                  {changeError}
                </div>
              )}
            </form>
          )}

          {passwordMode !== "loading" && linkSent && (
            <div className="flex items-center gap-1.5 p-2.5 rounded-lg border border-success/30 bg-success/10 text-success text-xs font-medium">
              <CheckCircle2 size={14} /> Link sent. Check <strong className="font-semibold">{user.email}</strong> and follow it to {passwordMode === "setup" ? "choose your password" : "reset your password"}.
            </div>
          )}
          {passwordMode !== "loading" && linkError && (
            <div className="p-2.5 rounded-lg border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium">
              {linkError}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-destructive/20">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Danger Zone</CardTitle>
          <CardDescription>Permanently delete your account and remove all data.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between p-4 border border-destructive/20 rounded-lg bg-destructive/5">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Delete Account</h4>
              <p className="text-xs text-muted-foreground mt-1">Once you delete your account, there is no going back. Please be certain.</p>
            </div>
            <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
              <Button variant="destructive" onClick={() => setShowConfirm(true)}>Delete Account</Button>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Are you absolutely sure?</DialogTitle>
                  <DialogDescription>
                    This action cannot be undone. This will permanently delete your account and remove your data from our servers.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowConfirm(false)} disabled={loading}>Cancel</Button>
                  <Button variant="destructive" onClick={handleDelete} disabled={loading}>
                    {loading ? "Deleting..." : "Yes, delete account"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardContent>
      </Card>
      </div>
    </TabsContent>
  )
}
